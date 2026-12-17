import math, sys
from PIL import Image, ImageDraw
BG=(15,118,110,255); LEAF=(255,255,255,255); VEIN=(15,118,110,255)
def heart(scale):
    pts=[]
    for i in range(400):
        t=2*math.pi*i/400
        x=16*math.sin(t)**3; y=13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)
        pts.append((x*scale*0.82,(y+17)*scale*0.97))  # tip at origin, lobes at +y
    return pts
def clover(size, frac, bg=True, rounded=True):
    S=size*4; im=Image.new('RGBA',(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    if bg:
        if rounded: d.rounded_rectangle([0,0,S-1,S-1],radius=int(S*0.22),fill=BG)
        else: d.rectangle([0,0,S,S],fill=BG)
    cx=cy=S/2; R=S*frac/2  # clover radius
    sc=R/30.0*0.98
    cy0=cy-R*0.12
    # stem
    w=max(2,int(S*frac*0.07))
    pts=[(cx+R*0.28*t*t, cy0+R*1.12*t) for t in [i/40 for i in range(41)]]
    [d.ellipse([px-w/2,py-w/2,px+w/2,py+w/2],fill=LEAF) for px,py in [(cx+R*0.28*t*t, cy0+R*1.12*t) for t in [i/400 for i in range(401)]]]; 
    ex,ey=pts[-1]; d.ellipse([ex-w/2,ey-w/2,ex+w/2,ey+w/2],fill=LEAF)
    for k in range(4):
        a=math.radians(45+90*k)
        h=heart(sc)
        rp=[(cx+ (x*math.cos(a)-y*math.sin(a)), cy0+ (x*math.sin(a)+y*math.cos(a))) for x,y in h]
        # rotate so lobes point outward: heart's +y axis -> direction angle a
        rp=[(cx+(x*math.cos(a+math.pi/2)+ -y*math.sin(a+math.pi/2)*-1), 0) for x,y in []] or rp
        d.polygon(rp,fill=LEAF)
        # vein
        vx,vy=-math.sin(a),math.cos(a)
        d.line([(cx,cy0),(cx+vx*R*0.62,cy0+vy*R*0.62)],fill=VEIN if bg else (15,118,110,255),width=max(1,int(S*frac*0.018)))
    d.ellipse([cx-S*frac*0.03,cy0-S*frac*0.03,cx+S*frac*0.03,cy0+S*frac*0.03],fill=VEIN)
    return im.resize((size,size),Image.LANCZOS)
if __name__=='__main__':
    clover(512,0.62).save('/tmp/icon/test.png')
