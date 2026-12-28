import sys
from PIL import Image
out,cols,w,*fs=sys.argv[1:]
cols=int(cols);w=int(w)
ims=[Image.open(f).convert('RGB') for f in fs]
ims=[i.resize((w,int(i.height*w/i.width)),Image.LANCZOS) for i in ims]
h=max(i.height for i in ims);rows=-(-len(ims)//cols)
s=Image.new('RGB',(cols*w,rows*h))
for k,i in enumerate(ims): s.paste(i,((k%cols)*w,(k//cols)*h))
s.save(out,quality=88)
