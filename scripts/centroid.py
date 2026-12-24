import sys,glob
from PIL import Image
import numpy as np
for d in sys.argv[1:]:
    xs=[];ys=[]
    for f in sorted(glob.glob(d+'/f*.png')):
        a=np.asarray(Image.open(f).convert('L'),float); H,W=a.shape
        bg=np.median(a); w=np.abs(a-bg)**2
        # ink strength: weight by deviation from bg
        if w.sum()==0: continue
        yy,xx=np.mgrid[0:H,0:W]
        xs.append(((w*xx).sum()/w.sum())/W); ys.append(((w*yy).sum()/w.sum())/H)
    print(d,len(xs),'x range %.3f..%.3f  y range %.3f..%.3f'%(min(xs),max(xs),min(ys),max(ys)) if xs else '')
    print(' x:',' '.join('%.2f'%v for v in xs)); print(' y:',' '.join('%.2f'%v for v in ys))
