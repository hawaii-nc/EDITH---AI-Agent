# Packs IQ3_S and IQ3_XXS/IQ2_XXS layers into Q4_K by hand. IQ3_S only has the levels +-1,3,...,15 times one scale for every 32 numbers,
# and Q4_K holds 16 evenly spaced levels with a scale and an offset for every 32 numbers, so nothing has to be rounded except the stored offset (16 bits).
import numpy as np
def pack(d2,ls,q,mn):  # d2: step, mn: offset per 256; ls: scale 0..63 for each 32; q: 0..15
    n=len(d2); L=ls.astype(np.uint8); out=np.empty((n,144),np.uint8)
    out[:,4:8]=L[:,:4]|((L[:,4:]>>4)<<6); out[:,8:12]=out[:,4:8]; out[:,12:16]=(L[:,4:]&15)|((L[:,4:]&15)<<4)
    q=q.reshape(n,4,2,32).astype(np.uint8); out[:,16:144]=(q[:,:,0]|(q[:,:,1]<<4)).reshape(n,128)
    out[:,0:2]=d2.astype('<f2').view(np.uint8).reshape(n,2); out[:,2:4]=mn.astype('<f2').view(np.uint8).reshape(n,2)
    return out
def iq3_s(b,x):  # b: raw blocks of 110 bytes, x: the same numbers as floats, from the engine itself
    b=np.frombuffer(b,np.uint8).reshape(-1,110); d=b[:,:2].copy().view('<f2').astype(np.float64)[:,0]; s=b[:,106:110]
    ls=np.empty((len(b),8),np.int64); ls[:,0::2]=2*(s&15)+1; ls[:,1::2]=2*(s>>4)+1
    u=(d[:,None]*ls)[:,:,None]; u=np.where(u==0,1,u); v=x.reshape(-1,8,32)/u; r=np.rint(v)
    if np.abs(v-r).max()>1e-3 or np.abs(r).max()>15 or (d.any() and ((r.astype(int)&1)==0)[d!=0].any()): raise ValueError('not the levels expected')
    q=np.where(d[:,None,None]==0,0,(r+15)/2).astype(np.uint8)
    return pack((2*d).astype(np.float32),ls,q.reshape(-1,256),(15*d).astype(np.float32)).tobytes()
def iq2_xxs(b,x):  # levels +-8,25,43: nearly even, so a little rounding
    b=np.frombuffer(b,np.uint8).reshape(-1,66); x=x.reshape(-1,8,32).astype(np.float64); d=b[:,:2].copy().view('<f2').astype(np.float64)[:,0]/8
    m=np.abs(x).max(2)/np.where(d==0,1,d)[:,None]
    ls=np.empty(m.shape,np.int64); best=np.full(m.shape,9.)
    for lev in (8,25,43):
        c=m/lev; k=np.rint(c); e=np.abs(c-k); ok=(e<1e-3)&(k%2==1)&(k<=31); 
        # the scale that puts every number of the 32 on a level
        v=np.abs(x)/(np.where(d==0,1,d)[:,None]*np.where(k<1,1,k))[:,:,None]; f=np.minimum(np.minimum(np.abs(v-8),np.abs(v-25)),np.abs(v-43)).max(2); f=np.where(ok,f,9); t=f<best; ls=np.where(t,k,ls).astype(np.int64); best=np.where(t,f,best)
    if best[d!=0].max()>.05: raise ValueError('not the levels expected')
    u=(d[:,None]*ls)[:,:,None]; v=x/np.where(u==0,1,u); step=17.1; q=np.clip(np.rint(v/step+2.5),0,5)
    return pack((step*d).astype(np.float32),ls,q.reshape(-1,256),(2.5*step*d).astype(np.float32)).tobytes()