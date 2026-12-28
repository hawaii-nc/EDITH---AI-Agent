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
for d in sys.argv[4:]:
    u=C.CDLL(os.path.abspath(d)); F(u,'ggml_cpu_init',None)(); E.append((os.path.basename(d).replace('ggml-cpu-alderlake','Ollama').replace('.dll',''),engine(u)))
p=os.path.expandvars(r'%USERPROFILE%\.ollama\models\blobs\sha256-449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db')
exec(open(sys.argv[1],encoding='utf-8-sig').read().split("al=kv.get")[0].replace("print(k,'=',str(x)[:200])","pass").replace("N.get(t,t)","t"))
al=32; base=(f.tell()+al-1)//al*al; M={a[0]:a for a in ts}; TH=12; rng=np.random.default_rng(1); W=sys.argv[3]
def dims(l): return (i64*len(l))(*l)
def fill(y): n=nb(y)//4; np.ctypeslib.as_array((C.c_float*n).from_address(data(y)))[:]=rng.standard_normal(n)
# A close copy of one written word, rebuilt step by step from the model's source with Edith's own numbers.
# Left out: the word lookup tables, and older text is a fixed 2048 words. Experts: the first 64 of 256 in each layer.
def O(n,*a): return F(B,n,vp,*a)
f_=C.c_float; i_=C.c_int
rms=O('ggml_rms_norm',vp,vp,f_); mul=O('ggml_mul',vp,vp,vp); add=O('ggml_add',vp,vp,vp); div=O('ggml_div',vp,vp,vp); silu=O('ggml_silu',vp,vp); sig=O('ggml_sigmoid',vp,vp); soft=O('ggml_softplus',vp,vp); smax=O('ggml_soft_max',vp,vp); srows=O('ggml_sum_rows',vp,vp); tr=O('ggml_transpose',vp,vp); getr=O('ggml_get_rows',vp,vp,vp)
v4=O('ggml_view_4d',vp,vp,i64,i64,i64,i64,sz,sz,sz,sz); r4=O('ggml_reshape_4d',vp,vp,i64,i64,i64,i64); rep4=O('ggml_repeat_4d',vp,vp,i64,i64,i64,i64); cat=O('ggml_concat',vp,vp,vp,i_); conv=O('ggml_ssm_conv',vp,vp,vp); cpy=O('ggml_cpy',vp,vp,vp); topk=O('ggml_argsort_top_k',vp,vp,i_); swi=O('ggml_swiglu_split',vp,vp,vp)
gdn=O('ggml_gated_delta_net_ext',vp,vp,vp,vp,vp,vp,vp,vp,vp,vp,vp,C.c_bool); pre=O('ggml_dsv4_hc_pre_gated',vp,vp,vp,f_); post=O('ggml_dsv4_hc_post',vp,vp,vp,vp,vp); fa=O('ggml_flash_attn_ext',vp,vp,vp,vp,vp,f_,f_,f_); perm=O('ggml_permute',vp,vp,i_,i_,i_,i_); scale=O('ggml_scale',vp,vp,f_); cont=O('ggml_cont',vp,vp)
N_EXP=64; Wt={}; need=0; want=[]
for n,a in M.items():
    if not n.startswith('blk.') or int(n.split('.')[1])>39: 
        if n not in('output.weight','output_hc_norm.weight','output_hc_down.weight','output_hc_up.weight'): continue
    if 'ple' in n or 'indexer' in n or 'token_embd' in n: continue
    d=list(a[1]); 
    if len(d)==3: d[2]=N_EXP
    if n.endswith('ffn_gate_inp.weight'): d[1]=N_EXP
    q=1
    for x in d[1:]: q*=x
    b=rs(a[2],d[0])*q; want.append((n,d,a[2],a[3],b)); need+=b+512
S_=128*128*32; NKV=2048
A=init(P(need+8*40*(S_*4+3*8192*4+NKV*512*2*2+4096)+(64<<20),None,False))
for n,d,t,o,b in want: x=new(A,t,len(d),dims(d)); f.seek(base+o); f.readinto((C.c_char*b).from_address(data(x))); Wt[n]=x
def leaf(t,*d): return new(A,t,len(d),dims(d))
mem=[]; SETS={}
def build(NT):
    st=[]; cs=[]; ks=[]; emb=leaf(0,2048,NT); c=init(P(64<<20,None,True)); g=ng(c,8192,False)
    def ex(x): bf(g,x); return x
    F4=4
    def mix(x,l,k):
        w=(lambda s: Wt[f'blk.{l}.hc_{k}_{s}.weight']) if l is not None else (lambda s: Wt['output_hc_'+s+'.weight'])
        xn=r4(c,mul(c,rms(c,x,1e-6),r4(c,w('norm'),2048,4,1,1)),8192,NT,1,1)
        if l is not None: li=scale(c,mm(c,w('down_inject'),xn),.25); lo=cont(c,v4(c,li,256,NT,1,1,1040,1040*NT,1040*NT,0)); inj=cont(c,v4(c,li,4,NT,1,1,1040,1040*NT,1040*NT,1024))
        else: lo=scale(c,mm(c,w('down'),xn),.25); inj=None
        gate=mm(c,w('up'),silu(c,lo)); return ex(pre(c,r4(c,xn,2048,4,NT,1),r4(c,gate,2048,4,NT,1),.25)),inj
    def comb(res,cur,inj): return post(c,r4(c,cur,2048,NT,1,1),res,r4(c,scale(c,sig(c,inj),2.0),4,NT,1,1),None)
    def linear(cur,l):
        w=lambda s: Wt[f'blk.{l}.{s}']; q=mm(c,w('attn_qkv_gate.weight'),cur); Q=12288*4; qkv=v4(c,q,8192,NT,1,1,Q,Q*NT,Q*NT,0); z=v4(c,q,128,32,NT,1,512,Q,Q*NT,8192*4)
        ba=mm(c,w('ssm_beta_alpha.weight'),cur); beta=sig(c,cont(c,v4(c,ba,1,32,NT,1,4,256,256*NT,0))); al=cont(c,v4(c,ba,32,NT,1,1,256,256*NT,256*NT,128))
        gt=r4(c,mul(c,soft(c,add(c,al,w('ssm_dt.bias'))),w('ssm_a')),1,32,NT,1)
        r=leaf(0,3*8192); C.memset(data(r),0,nb(r)); s=leaf(0,S_); C.memset(data(s),0,nb(s)); cs.append(r); st.append(s)
        L=(3+NT)*4; ci=cat(c,r4(c,r,3,8192,1,1),tr(c,qkv),0); ex(cpy(c,v4(c,ci,3,8192,1,1,L,L*8192,L*8192,NT*4),r4(c,r,3,8192,1,1)))
        co=silu(c,conv(c,ci,w('ssm_conv1d.weight'))); R=8192*4
        qq=rms(c,v4(c,co,128,16,NT,1,512,R,R*NT,0),1e-6); kk=rms(c,v4(c,co,128,16,NT,1,512,R,R*NT,8192),1e-6); vv=v4(c,co,128,32,NT,1,512,R,R*NT,16384)
        o=gdn(c,qq,kk,vv,gt,beta,r4(c,s,128,128,32,1),None,None,None,None,False); out=v4(c,o,128,32,NT,1,512,512*32,512*32*NT,0)
        ex(out); ex(cpy(c,v4(c,o,128,128,32,1,512,65536,S_*4,4096*4*NT),r4(c,s,S_,1,1,1)))
        nn=mul(c,mul(c,rms(c,out,1e-6),w('ssm_norm.weight')),sig(c,z)); return mm(c,w('ssm_out.weight'),r4(c,nn,4096,NT,1,1))
    def attn(cur,l):
        w=lambda s: Wt[f'blk.{l}.{s}.weight']; q=mm(c,w('attn_q'),cur); k=mm(c,w('attn_k'),cur); v=mm(c,w('attn_v'),cur)
        qn=mul(c,rms(c,v4(c,q,256,16,NT,1,2048,2048*16,2048*16*NT,0),1e-6),w('attn_q_norm')); kn=mul(c,rms(c,r4(c,k,256,2,NT,1),1e-6),w('attn_k_norm'))
        K=leaf(1,512,NKV); V=leaf(1,512,NKV); C.memset(data(K),0,nb(K)); C.memset(data(V),0,nb(V)); ks.extend([K,V]); ex(cpy(c,r4(c,kn,512,NT,1,1),v4(c,K,512,NT,1,1,1024,1024*NT,1024*NT,1024*5))); ex(cpy(c,v,v4(c,V,512,NT,1,1,1024,1024*NT,1024*NT,1024*5)))
        o=fa(c,perm(c,qn,0,2,1,3),perm(c,v4(c,K,256,2,NKV,1,512,1024,1024*NKV,0),0,2,1,3),perm(c,v4(c,V,256,2,NKV,1,512,1024,1024*NKV,0),0,2,1,3),None,1/16,0.0,0.0)
        return mm(c,w('attn_output'),r4(c,mul(c,r4(c,o,256,16,NT,1),sig(c,v4(c,q,256,16,NT,1,2048,2048*16,2048*16*NT,1024))),4096,NT,1,1))
    def ffn(cur,l):
        w=lambda s: Wt[f'blk.{l}.ffn_{s}.weight']; p=smax(c,mm(c,w('gate_inp'),cur)); sel=topk(c,p,8); we=r4(c,getr(c,r4(c,p,1,N_EXP,NT,1),sel),8,NT,1,1); we=r4(c,div(c,we,srows(c,we)),1,8,NT,1); ex(we)
        x=r4(c,cur,2048,1,NT,1); up=mmid(c,w('up_exps'),x,sel); ga=mmid(c,w('gate_exps'),x,sel); e=mul(c,mmid(c,w('down_exps'),swi(c,ga,up),sel),we); ex(e)
        T8=8192*8; m=v4(c,e,2048,NT,1,1,T8,T8*NT,T8*NT,0)
        for i in range(1,8): m=add(c,m,v4(c,e,2048,NT,1,1,T8,T8*NT,T8*NT,8192*i))
        sh=mm(c,w('down_shexp'),swi(c,mm(c,w('gate_shexp'),cur),mm(c,w('up_shexp'),cur)))
        return add(c,m,mul(c,sh,sig(c,mm(c,w('gate_inp_shexp'),cur))))
    x=ex(rep4(c,r4(c,emb,2048,1,NT,1),2048,4,NT,1))
    for l in range(40):
        m,inj=mix(x,l,'attn'); cur=linear(m,l) if f'blk.{l}.attn_qkv_gate.weight' in Wt else attn(m,l); x=comb(x,cur,inj); m,inj=mix(x,l,'ffn'); x=ex(comb(x,ffn(m,l),inj))
    m,_=mix(x,None,None); out=ex(mm(c,Wt['output.weight'],m)); ga=F(B,'ggml_gallocr_new',vp,vp)(F(B,'ggml_backend_cpu_buffer_type',vp)()); assert F(B,'ggml_gallocr_alloc_graph',C.c_bool,vp,vp)(ga,g)
    return c,g,emb,out,st+cs+ks
NS=[int(x) for x in os.environ.get('WORDS','1,2,3,4,6,8').split(',')]
for N in NS: SETS[N]=build(N)
def word(N): return (rng.standard_normal(2048*N)*.02).astype(np.float32).tobytes()
def go(i,N,w): c,g,emb,_,_=SETS[N]; C.memmove(data(emb),w,len(w)); t0=time.perf_counter(); E[i][1](c,g,TH); return (time.perf_counter()-t0)*1000
ok={}
for N in NS:
    mem=SETS[N][4]; z0=[C.string_at(data(t),nb(t)) for t in mem]; ws=[word(N) for _ in range(3)]; ref=None
    for i in range(len(E)):
        [C.memmove(data(t),b,len(b)) for t,b in zip(mem,z0)]; h=[]
        for w in ws: go(i,N,w); h.append(C.string_at(data(SETS[N][3]),nb(SETS[N][3])))
        h+=[C.string_at(data(t),nb(t)) for t in mem]; ref=h if ref is None else ref; ok[N,i]=h==ref
W4={N:[word(N) for _ in range(6)] for N in NS}; R={(i,N):[] for i in range(len(E)) for N in NS}; T0=time.time(); k=0
while time.time()-T0<float(sys.argv[2]):
    for N in NS:
        for j in range(len(E)): i=(j+k)%len(E); go(i,N,W4[N][k%6]); R[i,N].append(go(i,N,W4[N][(k+1)%6]))
    k+=1
print(k,'rounds; ms for N words in one go'); print(f'{"":14s}'+''.join(f'{N:>16d}' for N in NS))
for i,(nm,_) in enumerate(E): print(f'{nm:14s}'+''.join(f'{sorted(R[i,N])[len(R[i,N])//2]:9.1f}{" same" if ok[N,i] else " DIFF":>7s}' for N in NS))
for p_ in [x for x in sys.argv[4:] if 'prof' in x]:
    u=C.CDLL(os.path.abspath(p_)); pf=F(u,'edith_prof',C.c_char_p,i_,C.POINTER(C.c_double),C.POINTER(C.c_double),C.POINTER(C.c_longlong)); i=[e[0] for e in E].index(os.path.basename(p_)[:-4]); a=C.c_double(); b=C.c_double(); n=C.c_longlong(); tab={}
    for N in NS:
        op=0
        while pf(op,a,b,n): op+=1
        s=sum(go(i,N,W4[N][j%6]) for j in range(8))/8; op=0; T={}
        while True:
            nm=pf(op,a,b,n)
            if not nm: break
            if n.value: T[nm.decode()]=a.value+b.value
            op+=1
        z=s/sum(T.values()); 
        for kk,v in T.items(): tab.setdefault(kk,{})[N]=v*z
    print('where the time goes (ms)')
    for kk,r in sorted(tab.items(),key=lambda x:-max(x[1].values()))[:9]: print(f'{kk:18s}'+''.join(f'{r.get(N,0):12.1f}' for N in NS))