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
S=[]
def make(name,part,t,k,N,ne=None,total=None):
    if W!='all' and W not in name: return
    ns=[n for n,a in M.items() if n.endswith(part) and a[2]==t]; pick=ns[::max(1,len(ns)//k)][:k]; L=[]
    for n in pick:
        _,d,t,o=M[n]; d=list(d); 
        if ne and len(d)==3: d[2]=ne
        q=1
        for x in d[1:]: q*=x
        f.seek(base+o); L.append((f.read(rs(t,d[0])*q),d))
    c=init(P(sum(len(b) for b,_ in L)+(200<<20)+N*len(L)*(1<<18),None,False)); g=ng(c,4096,False); idt=[]; outs=[]; used=0
    for b,d in L:
        x=new(c,t,len(d),dims(d)); C.memmove(data(x),b,len(b))
        if len(d)==2: y=new(c,0,2,dims([d[0],N])); fill(y); r=mm(c,x,y); used+=len(b)
        else: y=new(c,0,3,dims([d[0],8,N])); fill(y); ids=new(c,26,2,dims([8,N])); idt.append((ids,d[2],N)); r=mmid(c,x,y,ids); used+=len(b)/d[2]*8
        outs.append(r); bf(g,r)
    S.append((name,(total or len(ns))/len(L),c,g,idt,outs,used*len(ns)/len(L),[[] for _ in E]))
def small(n):   # n tiny steps: the cost of all cores waiting for each other
    if W not in('all','steps'): return
    c=init(P(64<<20,None,False)); g=ng(c,8192,False); y=new(c,0,1,dims([64])); fill(y)
    for _ in range(n): y=add1(c,y,1.0)
    bf(g,y); a=new(c,0,2,dims([256,64])); fill(a); b=new(c,0,2,dims([256,1])); fill(b); bf(g,mm(c,a,b)); S.append((f'{n} tiny steps',5400/n,c,g,[],[y],0,[[] for _ in E]))
def experts():
    for t in sorted({a[2] for n,a in M.items() if '_exps.weight' in n}): make('experts '+tn(t).decode(),'_exps.weight',t,3,1,64)
experts()
for nm,part in [('attn_qkv_gate','attn_qkv_gate.weight'),('ssm_out','ssm_out.weight'),('attn_q','attn_q.weight'),('attn_output','attn_output.weight'),('output','output.weight')]:
    for t in sorted({a[2] for n,a in M.items() if n.endswith(part) and (nm!='output' or n=='output.weight')}):
        if nm=='output':
            k=[n for n in M if n=='output.weight']; sv=M; M={'output.weight':M['output.weight']}; make('layers output '+tn(t).decode(),part,t,1,1); M=sv
        else: make(f'layers {nm} '+tn(t).decode(),part,t,3,1)
small(1000)
if '4w' in sys.argv[2]:
    for t in sorted({a[2] for n,a in M.items() if '_exps.weight' in n}): make('experts 4 words '+tn(t).decode(),'_exps.weight',t,2,4,64)
def ids_():
    for ids,n,N in s[4]: np.ctypeslib.as_array((C.c_int32*(8*N)).from_address(data(ids))).reshape(N,8)[:]=np.argsort(rng.random((N,n)),1)[:,:8]
diff={}
for s in S:
    ids_(); ref=None
    for i,(nm,cp) in enumerate(E):
        cp(s[2],s[3],TH); o=np.concatenate([np.ctypeslib.as_array((C.c_float*(nb(r)//4)).from_address(data(r))).copy() for r in s[5]])
        if ref is None: ref=o
        diff[s[0],i]=0 if np.array_equal(ref,o) else float(np.abs(ref-o).max()/np.abs(ref).max())
T=float(sys.argv[2].split(',')[0]); T0=time.time(); k=0
while time.time()-T0<T:
    for s in S:
        ids_()
        for j in range(len(E)):
            i=(j+k)%len(E)
            t0=time.perf_counter(); E[i][1](s[2],s[3],TH); s[7][i].append((time.perf_counter()-t0)*1000*s[1])
    k+=1
print(f'{k} rounds. ms for one word, all such layers{"":3s}'+''.join(f'{e[0]:>16s}' for e in E)); tot=[0]*len(E)
for s in S:
    m=[sorted(o)[len(o)//2] for o in s[7]]; tot=[a+b for a,b in zip(tot,m)] if '4 words' not in s[0] else tot
    print(f'{s[0]:32s}{s[6]/1e6:7.0f} MB'+''.join(f'{x:9.2f}'+(' same ' if diff[s[0],i]==0 else f' {diff[s[0],i]:.0e}').rjust(7) for i,x in enumerate(m)))
print(f'{"sum":42s}'+''.join(f'{x:9.2f}       ' for x in tot))