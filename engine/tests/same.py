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
# Are the answers the same for every number format, 1 to 300 words at once, 1 to 12 threads, and odd inputs?
O=lambda n,*a: F(B,n,vp,*a)
gdn=O('ggml_gated_delta_net_ext',*[vp]*11,C.c_bool); v4=O('ggml_view_4d',vp,vp,i64,i64,i64,i64,sz,sz,sz,sz); cpy=O('ggml_cpy',vp,vp,vp); r4=O('ggml_reshape_4d',vp,vp,i64,i64,i64,i64)
def arr(t): n=nb(t)//4; return np.ctypeslib.as_array((C.c_float*n).from_address(data(t)))
bad=0; tests=0
def check(what,c,g,outs,th,mem=[]):
    global bad,tests
    ref=None; m0=[arr(m).copy() for m in mem]
    for nm,cp in E:
        for m,z in zip(mem,m0): arr(m)[:]=z
        cp(c,g,th); o=b''.join(arr(r).tobytes() for r in outs)+b''.join(arr(m).tobytes() for m in mem); tests+=1
        if ref is None: ref=o
        elif o!=ref: bad+=1; print('DIFFERENT',what,nm,th)
kinds={}
for n,a in M.items():
    if n.endswith('.weight') and len(a[1])>=2 and 'per_layer' not in n and 'conv' not in n: kinds.setdefault((a[2],len(a[1])),n)
for (t,k),n in sorted(kinds.items()):
    d=list(M[n][1]); d[1]=min(d[1],640 if k==2 else d[1])
    if k==3: d[2]=12
    b=rs(t,d[0])*int(np.prod(d[1:])); f.seek(base+M[n][3]); raw=f.read(b)
    for N in (1,2,3,7,8,9,33,300 if k==2 else 60):
        c=init(P(b+(260<<20),None,False)); x=new(c,t,k,dims(d)); C.memmove(data(x),raw,b); g=ng(c,64,False)
        if k==2: y=new(c,0,2,dims([d[0],N])); r=mm(c,x,y)
        else:
            y=new(c,0,3,dims([d[0],8 if N%2 else 1,N])); ids=new(c,26,2,dims([8,N])); np.ctypeslib.as_array((C.c_int32*(8*N)).from_address(data(ids))).reshape(N,8)[:]=np.argsort(rng.random((N,12)),1)[:,:8]; r=mmid(c,x,y,ids)
        bf(g,r); v=arr(y)
        for mode in range(3):
            v[:]=rng.standard_normal(len(v)); 
            if mode==1: v[::7]*=1000; v[1::5]=0
            if mode==2: v[:]=np.sign(v)      # every number at its largest value
            check(f'{tn(t).decode()} {n} words={N} mode={mode}',c,g,[r],[12,5,1][mode])
        free(c)
for T in (1,2,7,64):
  for inplace in (0,1):
    c=init(P(80<<20,None,False)); L=lambda *q: (lambda x:(arr(x).__setitem__(slice(None),rng.standard_normal(nb(x)//4)*.1),x)[1])(new(c,0,len(q),dims(list(q))))
    q=L(128,16,T,1); k_=L(128,16,T,1); v=L(128,32,T,1); gg=L(1,32,T,1); arr(gg)[:]=-np.abs(arr(gg)); be=L(1,32,T,1); s=L(128,128,32,1); s2=L(128,128,32,1)
    o=gdn(c,q,k_,v,gg,be,s,None,None,None,None,False); g=ng(c,64,False); at=128*32*T*4; to=s if inplace else s2
    cp_=cpy(c,v4(c,o,128,128,32,1,512,65536,65536*32,at),r4(c,to,128*128*32,1,1,1)); bf(g,cp_); out=v4(c,o,128,32,T,1,512,512*32,512*32*T,0); oo=new(c,0,1,dims([128*32*T])); bf(g,cpy(c,out,oo))
    for th in (12,1): check(f'layer memory words={T} in place={inplace}',c,g,[oo],th,[s,s2])
    free(c)
print(tests,'comparisons,',bad,'different')