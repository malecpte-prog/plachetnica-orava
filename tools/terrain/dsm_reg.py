import numpy as np, json, pyproj, cv2, sys
from scipy import ndimage
m=json.load(open('../zb/out/orava.json'))
DSM=np.load('dsm_mosaic.npy',mmap_mode='r'); dj=json.load(open('dsm_mosaic.json'))
DMR=np.load('../zb/dmr_mosaic.npy',mmap_mode='r'); mj=json.load(open('../zb/dmr_mosaic.json'))
tt=pyproj.Transformer.from_crs(4326,3046,always_xy=True); tj=pyproj.Transformer.from_crs(4326,8353,always_xy=True)
def samp(img,row,col):
    r0=int(row.min())-2;c0=int(col.min())-2;r1=int(row.max())+3;c1=int(col.max())+3
    return ndimage.map_coordinates(np.nan_to_num(np.asarray(img[r0:r1,c0:c1])),[row-r0,col-c0],order=1)
DX,DZ=float(sys.argv[1]),float(sys.argv[2])
hs=lambda v: (np.gradient(v,axis=1)-np.gradient(v,axis=0)).astype(np.float32)
for (cx,cz) in [(-4600,600),(2000,-2000),(-6000,4000),(4000,3000),(6000,-4000)]:
    n=1024; s=2
    xs=cx+np.arange(0,n,s)-n/2; zs=cz+np.arange(0,n,s)-n/2; X,Z=np.meshgrid(xs,zs)
    lon=m['lon0']+X/m['KX']; lat=m['lat0']-Z/m['KZ']
    E,N=tt.transform(m['lon0']+(X+DX)/m['KX'],m['lat0']-(Z+DZ)/m['KZ']); Es,Ns=tj.transform(lon,lat)
    a=np.clip(hs(samp(DSM,dj['N0']-N-0.5,E-dj['E0']-0.5)),-3,3); b=np.clip(hs(samp(DMR,mj['N0']-Ns-0.5,Es-mj['E0']-0.5)),-3,3)
    k=a.shape[0]; win=cv2.createHanningWindow((k,k),cv2.CV_32F)
    (dx,dy),r=cv2.phaseCorrelate(b,a,win)
    print(cx,cz,'posun x %.1f m z %.1f m'%(dx*s,dy*s),'resp %.2f'%r)
