# Times the engine's math functions on single layers from the file. Does not load or run the model.
import ctypes as C, os, struct, time, random, sys, collections
D=os.path.expandvars(r'%LOCALAPPDATA%\Programs\Ollama\lib\ollama'); os.add_dll_directory(D)
B=C.CDLL(D+r'\ggml-base.dll'); G=C.CDLL(D+r'\ggml.dll'); 
vp=C.c_void_p; i64=C.c_int64; sz=C.c_size_t
def F(l,n,r,*a): f=getattr(l,n); f.restype=r; f.argtypes=a; return f
load=F(G,'ggml_backend_load',vp,C.c_char_p); reg=load((D+r'\ggml-cpu-alderlake.dll').encode()); assert reg
U=C.CDLL(D+r'\ggml-cpu-alderlake.dll')
class P(C.Structure): _fields_=[('s',sz),('m',vp),('n',C.c_bool)]
init=F(B,'ggml_init',vp,P); free=F(B,'ggml_free',None,vp)
new=F(B,'ggml_new_tensor',vp,vp,C.c_int,C.c_int,C.POINTER(i64)); data=F(B,'ggml_get_data',vp,vp); nb=F(B,'ggml_nbytes',sz,vp)
mm=F(B,'ggml_mul_mat',vp,vp,vp,vp); mmid=F(B,'ggml_mul_mat_id',vp,vp,vp,vp,vp)
ng=F(B,'ggml_new_graph',vp,vp); bf=F(B,'ggml_build_forward_expand',None,vp,vp)
comp=F(U,'ggml_graph_compute_with_ctx',C.c_int,vp,vp,C.c_int)
qc=F(B,'ggml_quantize_chunk',sz,C.c_int,vp,vp,i64,i64,i64,vp)
rs=F(B,'ggml_row_size',sz,C.c_int,i64)
class TT(C.Structure): _fields_=[('name',C.c_char_p),('b',i64),('bi',i64),('ts',sz),('q',C.c_bool),('to',C.CFUNCTYPE(None,vp,vp,i64)),('fr',vp)]
tt=F(B,'ggml_get_type_traits',C.POINTER(TT),C.c_int)
dev=F(B,'ggml_backend_reg_dev_get',vp,vp,sz)(reg,0)
gp=F(B,'ggml_backend_reg_get_proc_address',vp,vp,C.c_char_p)(reg,b'ggml_backend_dev_get_extra_bufts')
ex=C.CFUNCTYPE(C.POINTER(vp),vp)(gp)(dev); extra=[]; i=0
while ex[i]: extra.append(ex[i]); i+=1
bn=F(B,'ggml_backend_buft_name',C.c_char_p,vp); rep=[b for b in extra if b'REPACK' in bn(b)]
print('extra:',[bn(b).decode() for b in extra])
aft=F(B,'ggml_backend_alloc_ctx_tensors_from_buft',vp,vp,vp); tset=F(B,'ggml_backend_tensor_set',None,vp,vp,sz,sz)
p=os.path.expandvars(r'%USERPROFILE%\.ollama\models\blobs\sha256-449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db')
exec(open(sys.argv[1],encoding='utf-8-sig').read().split("al=kv.get")[0].replace("print(k,'=',str(x)[:200])","pass").replace("N.get(t,t)","t"))
al=32; base=(f.tell()+al-1)//al*al; M={a[0]:a for a in ts}
def raw(n):
    _,d,t,o=M[n]; q=1
    for x in d[1:]: q*=x
    s=rs(t,d[0])*q; f.seek(base+o); return f.read(s),d,t
TH=12
def dims(l): return (i64*len(l))(*l)
def conv(b,d,t,to):
    n=d[0]*d[1]; fl=(C.c_float*n)(); src=C.create_string_buffer(b,len(b)); tt(t).contents.to(src,fl,n)
    out=C.create_string_buffer(rs(to,d[0])*d[1]); qc(to,fl,out,0,d[1],d[0],None); 
    back=(C.c_float*n)(); tt(to).contents.to(out,back,n)
    k=range(0,n,997); e=sum((fl[i]-back[i])**2 for i in k); s=sum(fl[i]**2 for i in k)
    return out.raw,(e/s)**.5
def timeit(layers,t,N,repack=False,reps=3):
    c=init(P(len(layers)*(0 if repack else len(layers[0][0]))+96*1024*1024+N*(layers[0][1][1]*4*(8 if len(layers[0][1])==3 else 1)+layers[0][1][0]*4*8+4096)*2*len(layers),None,False)); c2=init(P(1<<20,None,True)); ts_=[]
    for b,d in layers: ts_.append(new(c2 if repack else c,t,len(d),dims(d)))
    if repack: aft(c2,rep[0])
    for (b,d),x in zip(layers,ts_):
        if repack: tset(x,b,0,len(b))
        else: C.memmove(data(x),b,len(b))
    g=ng(c)
    for (b,d),x in zip(layers,ts_):
        if len(d)==2: y=new(c,0,2,dims([d[0],N])); C.memset(data(y),0,nb(y)); fill(y); o=mm(c,x,y)
        else:
            y=new(c,0,3,dims([d[0],8,N])); C.memset(data(y),0,nb(y)); fill(y); ids=new(c,26,2,dims([8,N])); a=(C.c_int32*(8*N)).from_address(data(ids))
            for r in range(N): a[r*8:r*8+8]=random.sample(range(d[2]),8)
            o=mmid(c,x,y,ids)
        bf(g,o)
    comp(c,g,TH); best=[]
    for _ in range(reps): t0=time.perf_counter(); comp(c,g,TH); best.append(time.perf_counter()-t0)
    free(c); return sorted(best)[len(best)//2]*1000/len(layers)
import array
rnd=array.array('f',[random.gauss(0,1) for _ in range(1<<16)]).tobytes()
def fill(y):
    n=nb(y); a=data(y); o=0
    while o<n: k=min(n-o,len(rnd)); C.memmove(a+o,rnd,k); o+=k

K=C.WinDLL('kernel32'); K.GetCurrentThread.restype=vp; K.SetThreadAffinityMask.argtypes=[vp,C.c_size_t]; K.SetThreadAffinityMask.restype=C.c_size_t
def pin(m): K.SetThreadAffinityMask(K.GetCurrentThread(),m)
def bench(layers,t,th,reps=5):
    c=init(P(sum(len(b) for b,_ in layers)+(64<<20),None,False)); g=ng(c); idt=[]
    for b,d in layers:
        x=new(c,t,len(d),dims(d)); C.memmove(data(x),b,len(b))
        if len(d)==2: y=new(c,0,2,dims([d[0],1])); fill(y); o=mm(c,x,y)
        else:
            y=new(c,0,3,dims([d[0],8,1])); fill(y); ids=new(c,26,2,dims([8,1])); idt.append((ids,d[2])); o=mmid(c,x,y,ids)
        bf(g,o)
    r=[]
    for k in range(reps+1):
        for ids,n in idt: (C.c_int32*8).from_address(data(ids))[:]=random.sample(range(n),8)
        t0=time.perf_counter(); comp(c,g,th); r.append(time.perf_counter()-t0)
    free(c); used=sum(len(b)*(8/d[2] if len(d)==3 else 1) for b,d in layers); m=sorted(r[1:])[reps//2]
    return used/1e9/m,m*1000

from concurrent.futures import ThreadPoolExecutor
pool=ThreadPoolExecutor(12)
def part_conv(b,d,t,to,ne):  # the first ne experts in another format, by engine's own converter
    n=d[0]*d[1]; sf=rs(t,d[0])*d[1]; st=rs(to,d[0])*d[1]; out=C.create_string_buffer(st*ne); src=C.create_string_buffer(b[:sf*ne],sf*ne); a0=C.addressof(src); a1=C.addressof(out)
    B.ggml_quantize_init.argtypes=[C.c_int]; B.ggml_quantize_init(to)
    f1=tt(t).contents.to; f2=tt(to).contents.to
    def one(e):
        fl=(C.c_float*n)(); f1(a0+e*sf,fl,n); qc(to,fl,a1+e*st,0,d[1],d[0],None)
        if e: return 0,0
        back=(C.c_float*n)(); f2(a1+e*st,back,n); k=range(0,n,97); return sum((fl[i]-back[i])**2 for i in k),sum(fl[i]**2 for i in k)
    r=list(pool.map(one,range(ne))); return out.raw,[d[0],d[1],ne],(r[0][0]/r[0][1])**.5
def bench2(layers,t,th,N,rep_,reps):
    c=init(P((0 if rep_ else sum(len(b) for b,_ in layers))+(1400<<20)+len(layers)*N*8*4*12000,None,False)); c2=init(P(1<<20,None,True)); g=ng(c); idt=[]; xs=[new(c2 if rep_ else c,t,3,dims(d)) for _,d in layers]
    buf=aft(c2,rep[0]) if rep_ else None
    for (b,d),x in zip(layers,xs):
        if rep_: tset(x,b,0,len(b))
        else: C.memmove(data(x),b,len(b))
        y=new(c,0,3,dims([d[0],8,N])); fill(y); ids=new(c,26,2,dims([8,N])); idt.append((ids,d[2])); bf(g,mmid(c,x,y,ids))
    r=[]
    for k in range(reps+1):
        for ids,n in idt:
            a=(C.c_int32*(8*N)).from_address(data(ids))
            for q in range(N): a[q*8:q*8+8]=random.sample(range(n),8)
        t0=time.perf_counter(); comp(c,g,th); r.append(time.perf_counter()-t0)
    free(c); 
    if buf: F(B,'ggml_backend_buffer_free',None,vp)(buf)
    free(c2); return sorted(r[1:])[reps//2]*1000/len(layers)


import sys; sys.path.insert(0,os.path.dirname(sys.argv[0])); import exact, numpy as np
def floats(b,t,cols):
    n=len(b)//rs(t,cols)*cols; out=np.empty(n,np.float32); src=C.create_string_buffer(b,len(b)); tt(t).contents.to(src,out.ctypes.data,n); return out
def byhand(b,d,t,ne):
    s=rs(t,d[0])*d[1]; f={21:exact.iq3_s,16:exact.iq2_xxs}[t]
    def one(e):
        r=b[e*s:(e+1)*s]; x=floats(r,t,d[0]); o=f(r,x); y=floats(o,12,d[0]); return o,float(((x-y)**2).sum()),float((x**2).sum()),float(np.abs(x-y).max()/np.abs(x).max())
    z=list(ThreadPoolExecutor(6).map(one,range(ne))); return b''.join(q[0] for q in z),[d[0],d[1],ne],(sum(q[1] for q in z)/sum(q[2] for q in z))**.5,max(q[3] for q in z)

# Writes a copy of the model file in which only the IQ3_S expert layers are stored as Q4_K. Everything else is copied byte for byte.
# Usage: build.py gg.py test|make|check <new file>
mode,dst=sys.argv[2],sys.argv[3]
IQ3S,Q4K=21,12
names=[a[0] for a in sorted(ts,key=lambda a:a[3])]; todo=[n for n in names if M[n][2]==IQ3S and '_exps.' in n]
def convert(n,limit=None):
    b,d,t=raw(n); o,_,e,mx=byhand(b,d,t,limit or d[2]); return o,e,mx
if mode=='test':
    for n in (todo[0],todo[1],todo[-1]): o,e,mx=convert(n,64); print(n,f'average change {e*100:.5f} %, biggest {mx*100:.5f} %')
    ok=e<1e-3 and mx<1e-3; print('SAME' if ok else 'DIFFERENT'); sys.exit(0 if ok else 1)
# where the list of parts starts in the file: right after the settings
f.seek(8); f.read(4+0) ; f.seek(4); r('I'); r('Q'); nk_=r('Q')
for _ in range(nk_): s(); v(r('I'))
infos=f.tell(); f.seek(0); head=f.read(infos)
def length(d,t):
    q=1
    for x in d[1:]: q*=x
    return rs(t,d[0])*q
off={}; at_=0
for n in names: off[n]=at_; at_=(at_+length(M[n][1],Q4K if n in todo else M[n][2])+al-1)//al*al
table=b''.join(struct.pack('<Q',len(n.encode()))+n.encode()+struct.pack('<I',len(d))+struct.pack(f'<{len(d)}Q',*d)+struct.pack('<IQ',Q4K if n in todo else t,off[n]) for n,d,t,_ in ts)
start=(len(head)+len(table)+al-1)//al*al; total=start+at_
if mode=='make':
    t0=time.time(); worst=0
    with open(dst,'wb') as g:
        g.write(head+table); g.write(b'\0'*(start-g.tell()))
        for k,n in enumerate(names):
            assert g.tell()==start+off[n]
            if n in todo:
                o,e,mx=convert(n); assert e<1e-3 and mx<1e-3,(n,e,mx); worst=max(worst,mx); g.write(o); print(f'{n} {mx*100:.4f} % {time.time()-t0:.0f}s',flush=True)
            else:
                left=length(M[n][1],M[n][2]); f.seek(base+M[n][3])
                while left: b=f.read(min(left,1<<25)); g.write(b); left-=len(b)
            g.write(b'\0'*((-g.tell())%al))
        assert g.tell()==total
    print(f'MADE {total/1e9:.2f} GB, {len(todo)} layers repacked, biggest change of any number {worst*100:.4f} %, {time.time()-t0:.0f}s')
if mode=='check':  # reads the new file back as a stranger would
    h=open(dst,'rb'); assert h.read(len(head)+len(table))==head+table and os.path.getsize(dst)==total; same=0; ok=0
    for n in names:
        _,d,t,_=M[n]; h.seek(start+off[n])
        if n in todo:
            S1,S2=rs(IQ3S,d[0])*d[1],rs(Q4K,d[0])*d[1]; A=raw(n)[0]; Z=h.read(S2*d[2])
            def one(e_):
                x=floats(A[e_*S1:(e_+1)*S1],IQ3S,d[0]); y=floats(Z[e_*S2:(e_+1)*S2],Q4K,d[0]); return float(np.abs(x-y).max()/np.abs(x).max())
            assert max(ThreadPoolExecutor(6).map(one,range(0,d[2],4)))<1e-3,n; ok+=1
        else:
            left=length(d,t); f.seek(base+M[n][3])
            while left: k=min(left,1<<25); assert f.read(k)==h.read(k),n; left-=k
            same+=1
    print(f'CHECKED {same} parts identical byte for byte, {ok} repacked layers hold the same numbers')