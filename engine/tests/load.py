import ctypes as C,os,sys
D=os.path.expandvars(r'%LOCALAPPDATA%\Programs\Ollama\lib\ollama'); os.add_dll_directory(D); C.CDLL(D+r'\ggml-base.dll'); G=C.CDLL(D+r'\ggml.dll'); f=G.ggml_backend_load; f.restype=C.c_void_p; f.argtypes=[C.c_char_p]
for p in sys.argv[1:]:
    u=C.CDLL(p); print(os.path.basename(p),'fits this processor, score',u.ggml_backend_score(),'- loads:',bool(f(p.encode())))