import struct,sys,os,collections
p=os.path.expandvars(r'%USERPROFILE%\.ollama\models\blobs\sha256-449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db')
f=open(p,'rb')
def r(x): return struct.unpack('<'+x,f.read(struct.calcsize(x)))[0]
def s(): return f.read(r('Q')).decode('utf8','replace')
T={0:'B',1:'b',2:'H',3:'h',4:'I',5:'i',6:'f',7:'?',10:'Q',11:'q',12:'d'}
def v(t):
    if t==8: return s()
    if t==9:
        a=r('I');n=r('Q'); l=[v(a) for _ in range(n)]; return l if n<50 else f'<{n}>'
    return r(T[t])
f.read(4);print('ver',r('I'));nt=r('Q');nk=r('Q')
kv={}
for _ in range(nk):
    k=s();kv[k]=v(r('I'))
for k,x in kv.items():
    if not k.startswith('tokenizer') : print(k,'=',str(x)[:200])
N={0:'F32',1:'F16',2:'Q4_0',8:'Q8_0',10:'Q2_K',11:'Q3_K',12:'Q4_K',13:'Q5_K',14:'Q6_K',16:'IQ2_XXS',17:'IQ2_XS',18:'IQ3_XXS',19:'IQ1_S',20:'IQ4_NL',21:'IQ3_S',22:'IQ2_S',23:'IQ4_XS',29:'IQ1_M',30:'BF16',34:'TQ1_0',35:'TQ2_0'}
ts=[]
for _ in range(nt):
    n=s();d=[r('Q') for _ in range(r('I'))];t=r('I');o=r('Q');ts.append((n,d,N.get(t,t),o))
al=kv.get('general.alignment',32);base=(f.tell()+al-1)//al*al;end=os.path.getsize(p)-base
so=sorted(ts,key=lambda x:x[3]);size={a[0]:(so[i+1][3] if i+1<len(so) else end)-a[3] for i,a in enumerate(so)}
import re
g=collections.defaultdict(lambda:[0,0,collections.Counter(),None])
for n,d,t,o in ts:
    k=re.sub(r'\d+','N',n);g[k][0]+=1;g[k][1]+=size[n];g[k][2][t]+=1;g[k][3]=d
for k,x in sorted(g.items(),key=lambda z:-z[1][1]): print(f'{k:42s} n={x[0]:3d} {x[1]/1e6:9.1f}MB {dict(x[2])} {x[3]}')
