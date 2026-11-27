"""Build a fixed torso and a straight, arc-length sampled tail texture from our overhead art."""
from pathlib import Path
import cv2, numpy as np, json
root=Path(__file__).resolve().parents[2]/'public'/'overhead'
# Photo landmarks in a 300-wide contact sheet. Last point extends just beyond the tuft.
paths={
'cream':[(219,105),(233,102),(245,93),(250,80),(248,68),(242,58),(228,50)],
'orange':[(227,115),(239,109),(249,98),(254,83),(253,66),(247,54),(233,46)],
'black':[(224,112),(236,108),(246,97),(254,83),(255,67),(249,54),(231,47)],
'grey':[(222,112),(237,109),(248,101),(253,86),(252,69),(245,58),(226,49)],
'white':[(227,103),(240,100),(249,93),(254,83),(252,69),(245,59),(236,55),(225,58)],
'shiba':[(226,103),(236,101),(245,94),(251,83),(251,73),(248,64),(242,58),(236,57),(231,60)],
'brown':[(247,104),(257,99),(265,87),(267,72),(263,58),(255,48),(245,46),(232,52)],
'tan':[(228,106),(241,103),(250,95),(255,82),(253,66),(246,55),(231,48)]}
out=root/'tails';out.mkdir(exist_ok=True)
meta={}
for name,path in paths.items():
 im=cv2.imread(str(root/(name+'.webp')),cv2.IMREAD_UNCHANGED)
 h,w=im.shape[:2];p=np.array(path,dtype=float)*w/300
 # Extend through the transparent pixels beyond the tuft. Endpoints are landmarks inside fur.
 heading=p[-1]-p[-2]
 p=np.vstack((p,p[-1]+heading/np.linalg.norm(heading)*w*.035))
 # Smooth densely sampled centerline before resampling it into equal-length links.
 p=np.vstack([np.interp(np.linspace(0,len(p)-1,301),np.arange(len(p)),axis) for axis in p.T]).T
 p=cv2.GaussianBlur(p.reshape(301,1,2),(1,19),4).reshape(-1,2)
 arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
 def sample(t):return np.stack([np.interp(t,arc,v) for v in p.T],axis=-1)
 pts=sample(np.linspace(0,arc[-1],26))
 n=max(32,round(arc[-1]));center=sample(np.linspace(0,arc[-1],n))
 tangent=np.gradient(center,axis=0);tangent/=np.linalg.norm(tangent,axis=1)[:,None]
 normal=np.stack([-tangent[:,1],tangent[:,0]],axis=1)
 radius=round(w*(.073 if name in ['grey','shiba','tan'] else .048))
 grid=center[None,:,:]+np.arange(-radius,radius+1)[:,None,None]*normal
 if name=='shiba':
  # The curled tuft lies beside the haunch. Split along their shared outline
  # instead of erasing a brush-width circle around the tuft.
  yy,xx=np.mgrid[:h,:w]*300/w
  seam_y=[64,73,78,84,89,95,101,107,112,117]
  seam_x=[215,220,224,227,229,231,232,233,232,230]
  seam=np.interp(yy,seam_y,seam_x)
  body_weight=np.clip((seam-xx)*w/300+.5,0,1)
  tail_photo=im.copy()
  tail_photo[:,:,3]=np.round(im[:,:,3]*np.clip((xx-seam+4)*w/300,0,1))
 else:tail_photo=im
 ribbon=cv2.remap(tail_photo,grid[:,:,0].astype('float32'),grid[:,:,1].astype('float32'),cv2.INTER_LINEAR)
 # Curled tips can project over the flank. End the sampled ribbon with a rounded fur cap.
 rows,cols=np.mgrid[:ribbon.shape[0],:n]
 cap=radius*.74
 distance=np.sqrt(np.maximum(cols-(n-1-cap),0)**2+(rows-radius)**2)
 feather=np.clip((cap-distance)/2,0,1)
 ribbon[:,:,3]=np.round(ribbon[:,:,3]*np.where(cols>n-1-cap,feather,1)).astype('uint8')
 # Remove the detached part from the torso, retaining a small overlapping root socket.
 yy,xx=np.mgrid[:h,:w];mask=np.zeros((h,w),np.uint8)
 cv2.polylines(mask,[np.round(p).astype('int32')],False,255,radius*2+2)
 axial=(xx-p[0,0])*tangent[0,0]+(yy-p[0,1])*tangent[0,1]
 # Keep full alpha over the anchored first links, then feather the root into the moving fur.
 fade=np.clip((axial-w*.012)/(w*.023),0,1)
 distal=np.zeros_like(mask)
 cv2.polylines(distal,[np.round(p[120:]).astype('int32')],False,255,radius*2+2)
 fade=np.maximum(fade,distal/255)
 if name=='shiba':
  # Keep the original legs and the entire torso; clip only the isolated curl.
  im[:,:,3]=np.round(im[:,:,3]*body_weight)
  # Taper both edges continuously along the ribbon, including its rounded tip.
  phase=np.linspace(0,1,n)
  half=np.interp(phase,[0,.2,.50,.68,.78,1],[12,13,13,13,12,12])*w/300
  tip=np.clip((n-1-cols)/half,0,1)
  half=half*np.sqrt(1-(1-tip)**2)
  ribbon[:,:,3]=np.round(ribbon[:,:,3]*np.clip(half-np.abs(rows-radius)+.5,0,1))
 else:
  im[:,:,3]=np.round(im[:,:,3]*(1-(mask/255)*fade)).astype('uint8')
 cv2.imwrite(str(out/(name+'-body.webp')),im,[cv2.IMWRITE_WEBP_QUALITY,92])
 cv2.imwrite(str(out/(name+'.webp')),ribbon,[cv2.IMWRITE_WEBP_QUALITY,93])
 meta[name]={'points':(pts/w).round(6).tolist(),'radius':radius/w}
(root/'../../src/ui/tail-shapes.json').resolve().write_text(json.dumps(meta,separators=(',',':')))
