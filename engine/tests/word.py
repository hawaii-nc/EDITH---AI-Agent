# Compares versions of the engine's math file on single layers out of Edith's file: same answers? how fast? Never loads the whole model.
# bench.py <gg.py> <seconds> <filter> <dll> [<dll> ...]   (Ollama's own is always the first one)
import ctypes as C, os, struct, time, sys, collections, numpy as np
D=os.path.expandvars(r'%LOCALAPPDATA%\Programs\Ollama\lib\ollama'); os.add_dll_directory(D); os.add_dll_directory(os.path.dirname(os.path.abspath(__file__))+r'\llvm\bin')
B=C.CDLL(D+r'\ggml-base.dll'); vp=C.c_void_p; i64=C.c_int64; sz=C.c_size_t
def F(l,n,r,*a): f=getattr(l,n); f.restype=r; f.argtypes=a; return f
class P(C.Structure): _fields_=[('s',sz),('m',vp),('n',C.c_bool)]
init=F(B,'ggml_init',vp,P); free=F(B,'ggml_free',None,vp); new=F(B,'ggml_new_tensor',vp,vp,C.c_int,C.c_int,C.POINTER(i64)); data=F(B,'ggml_get_data',vp,vp); nb=F(B,'ggml_nbytes',sz,vp)
mm=F(B,'ggml_mul_mat',vp,vp,vp,vp); mmid=F(B,'ggml_mul_mat_id',vp,vp,vp,vp,vp); add1=F(B,'ggml_scale',vp,vp,vp,C.c_float); ng=F(B,'ggml_new_graph_custom',vp,vp,sz,C.c_bool); bf=F(B,'ggml_build_forward_expand',None,vp,vp); rs=F(B,'ggml_row_size',sz,C.c_int,i64); tn=F(B,'ggml_type_name',C.c_char_p,C.c_int)
class PL(C.Structure): _fields_=[('size',sz),('work',vp),('nt',C.c_int),('tp',vp),('cb',vp),('cbd',vp),('ref',C.c_bool)]
WS=[C.create_string_buffer(1<<20)]
def engine(u):
    plan=F(u,'ggml_graph_plan',PL,vp,C.c_int,vp); go=F(u,'ggml_graph_compute',C.c_int,vp,C.POINTER(PL))
    def run(c,g,th):
        q=plan(g,th,None)
        if q.size+64>len(WS[0]): WS[0]=C.create_string_buffer(q.size+64)
        q.work=(C.addressof(WS[0])+63)&~63; return go(g,C.byref(q))
    return run
E=[]
for d in [D+r'\ggml-cpu-alderlake.dll']+sys.argv[4:]:
    u=C.CDLL(os.path.abspath(d)); F(u,'ggml_cpu_init',None)(); E.append((os.path.basename(d).replace('ggml-cpu-alderlake','Ollama').replace('.dll',''),engine(u)))
p=os.path.expandvars(r'%USERPROFILE%\.ollama\models\blobs\sha256-449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db')
exec(open(sys.argv[1],encoding='utf-8-sig').read().split("al=kv.get")[0].replace("print(k,'=',str(x)[:200])","pass").replace("N.get(t,t)","t"))
al=32; base=(f.tell()+al-1)//al*al; M={a[0]:a for a in ts}; TH=12; rng=np.random.default_rng(1); W=sys.argv[3]
def dims(l): return (i64*len(l))(*l)
def fill(y): n=nb(y)//4; np.ctypeslib.as_array((C.c_float*n).from_address(data(y)))[:]=rng.standard_normal(n)
# One word's worth of all the big multiplications in Edith, in her order, in one go. Experts: the first 64 of each layer's 256, a random 8 each time.
import re, threading
NE=64; TP={0,1,8,12,13,14,16,17,18,19,20,21,22,23,29,30}; pick=[]
for n,a in sorted(M.items(),key=lambda z:(int(re.match(r'blk\.(\d+)',z[0]).group(1)) if z[0].startswith('blk.') else 999, z[1][3])):
    _,d,t,o=a
    if not n.endswith('.weight') or 'token_embd' in n or 'conv' in n or 'norm' in n or len(d)<2 or 'mtp' in n: continue
    d=list(d); 
    if len(d)==3: d[2]=min(NE,d[2])
    pick.append((n,d,t,o,rs(t,d[0])*int(np.prod(d[1:]))))
tot=sum(z[4] for z in pick); c=init(P(tot+(400<<20)+len(pick)*70000,None,False)); g=ng(c,8192,False); idt=[]; outs=[]; used={}
for n,d,t,o,b in pick:
    x=new(c,t,len(d),dims(d)); f.seek(base+o); f.readinto((C.c_char*b).from_address(data(x)))
    if len(d)==2: y=new(c,0,2,dims([d[0],1])); fill(y); r=mm(c,x,y); u_=b
    else: y=new(c,0,3,dims([d[0],8,1])); fill(y); ids=new(c,26,2,dims([8,1])); idt.append((ids,d[2])); r=mmid(c,x,y,ids); u_=b/d[2]*8
    outs.append(r); bf(g,r); k='experts' if len(d)==3 else re.sub(r'blk\.\d+\.|\.weight','',n); used[k]=used.get(k,0)+u_
def ids_():
    for ids,n in idt: np.ctypeslib.as_array((C.c_int32*8).from_address(data(ids)))[:]=rng.choice(n,8,False)
ids_(); ref=None; same=[]
for nm,cp in E:
    cp(c,g,TH); o=np.concatenate([np.ctypeslib.as_array((C.c_float*(nb(r)//4)).from_address(data(r))).copy() for r in outs]); ref=o if ref is None else ref; same.append(np.array_equal(ref,o))
R=[[] for _ in E]; T0=time.time(); k=0
while time.time()-T0<float(sys.argv[2]):
    ids_()
    for j in range(len(E)): i=(j+k)%len(E); t0=time.perf_counter(); E[i][1](c,g,TH); R[i].append((time.perf_counter()-t0)*1000)
    k+=1
print(f'{len(pick)} multiplications, {sum(used.values())/1e9:.2f} GB read per word; {k} rounds')
if W=='all': print({a:round(b/1e6) for a,b in sorted(used.items(),key=lambda z:-z[1])})
for (nm,_),r,q in zip(E,R,same): m=sorted(r); print(f'{nm:14s} {m[len(m)//2]:7.1f} ms   (a quarter of them under {m[len(m)//4]:.1f})   {"same answers" if q else "DIFFERENT ANSWERS"}')