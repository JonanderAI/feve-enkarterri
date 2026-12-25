# puts the known places in the map: takes the plan of each one, looks for its open side and removes the plain house that stood there
import json,math,numpy as np,shutil,os
from shapely.geometry import Polygon,Point,LineString
src=open('/tmp/casas2.py').read();exec(src[:src.index("O=json.load(open('/tmp/edificios_osm.json'))")])
R='/home/claude/feve/data/e/'
if not os.path.exists('/tmp/bak_e'):shutil.copytree(R,'/tmp/bak_e')
PL=json.load(open('/tmp/pl.json'))+json.load(open('/tmp/pl2.json'));J={}
def tile(i,j):
    if (i,j) not in J:
        J[i,j]=json.load(open(f'/tmp/bak_e/{i}_{j}.json')) if os.path.exists(f'/tmp/bak_e/{i}_{j}.json') else {}
        if isinstance(J[i,j],list):J[i,j]={'b':J[i,j]}
    return J[i,j]
def houses(x,z,d=60):
    o=[]
    for i in range(int((x-d)//W),int((x+d)//W)+1):
        for j in range(int((z-d)//W),int((z+d)//W)+1):
            for q in tile(i,j).get('b',[]):
                X=Z=0;P=[]
                for t in range(3,3+q[2]*2,2):X+=q[t];Z+=q[t+1];P.append((X/4+i*W,Z/4+j*W))
                p=Polygon(P).buffer(0)
                if p.distance(Point(x,z))<d:o.append((p,q,(i,j)))
    return o
def rect(P):
    r=np.array(P.minimum_rotated_rectangle.exterior.coords)[:4];return r.mean(0),r
S=[ # name, near, flags, eaves or None
 ('Palacio de Horcasitas',None,1),('Palacio de Urrutia',None,1),
 ('Ayuntamiento de Zalla',None,1),('Casa de Juntas de Avellaneda',None,1|16),('Palacio Zubieta',None,1|4),
 ('Ayuntamiento',(21857,11062),0),('Palacio Quadra-Salcedo',None,1),('Palacio Hurtado de Amézaga',None,1),('Palacio Arancibia',None,0),('Torre de La Puente o de Romarate',None,1|16),
 ('Arenaza jauregia',None,0),('Ayuntamiento de Gordexola',None,2|8),('Ayuntamiento de Karrantza',(338,9438),0|8),('Casa consistorial de Trucios-Turtzioz',None,0|8),
 ('Casa consistorial de Arcentales',None,0|8),('Garapeko udaletxea',(17075,5380),0|8),('Merino Jauregia',None,1),('Gonzalez de Olaso Jauregia',None,1),('Urrutia de la Mella jauregia',None,1),('Palacio Serrano',None,0),
 ('Ayuntamiento de Lanestosa',None,2|8),('Ayuntamiento de Valle de Villaverde',None,8),('Okondoko udaletxea',None,2|8),('Casona del Indiano',None,0),('Palacio de los Martínez de la Riva',None,1)]
def drop(P):
    c=P.centroid
    for p,q,k in houses(c.x,c.y):
        a=p.intersection(P).area
        if a>.45*p.area or a>.6*P.area:
            tile(*k)['b']=[v for v in tile(*k)['b'] if v is not q]
def put(x,z,q):
    i,j=int(x//W),int(z//W);tile(i,j).setdefault('m',[]).append([q[0],round(x-i*W,1),round(z-j*W,1)]+q[1:])
for n,near,f in S:
    P=None
    for t,p in PL:
        if t.get('name')==n and len(p)>3:
            c=np.mean(p,0)
            if near is None or math.dist(c,near)<40:P=Polygon(p).buffer(0);break
    if P is None:
        h=min(houses(*near),key=lambda v:v[0].distance(Point(near)));P=h[0]
        if P.distance(Point(near))>15:print('??',n);continue
    c,r=rect(P);X,Y,h=cells(P,1.2,1.2);h=h[h>2.5]
    if len(h)<4:hh=[q[0]/10 for p,q,_ in houses(*c) if p.intersection(P).area>.4*P.area];e,rf=(hh or [8])[0],2.2
    else:e,rf=np.percentile(h,[12,97]);e=float(e);rf=float(rf-e)
    hs=[p for p,_,_ in houses(*c,40) if p.intersection(P).area<.3*min(p.area,P.area)];best=None
    for k in range(4):
        a,b=r[k],r[(k+1)%4];m=(a+b)/2;nn=(m-c)/np.hypot(*(m-c));w=math.dist(a,b);free=30
        for s in(-.3,0,.3):
            l=LineString([m+(b-a)*s+nn*.8,m+(b-a)*s+nn*30]);free=min([free]+[Point(m+(b-a)*s).distance(p) for p in hs if p.intersects(l)])
        sc=min(free,22)+min(w,26)*.7
        if best is None or sc>best[0]:best=(sc,k,nn,w,math.dist(r[k],r[(k+3)%4]))
    _,k,nn,w,v=best;yaw=math.atan2(-nn[1],nn[0]);drop(P);e=max(5.8,min(e,15));rf=max(1.6,min(rf,3.6));put(c[0],c[1],[11,round(yaw,3),round(w,1),round(v,1),round(e,1),round(rf,1),f]);print(n[:34],[round(q) for q in c],'w',round(w,1),'v',round(v,1),'h',round(e,1),round(rf,1))
# Balmaseda's town hall is one end of a long block: it is taken out of it, looking at the church
Q=min(houses(13926,12639),key=lambda v:v[0].distance(Point(13926,12639)));B=Q[0];c,r=rect(B);best=min(range(4),key=lambda k:((r[k]+r[(k+1)%4])/2-np.array([13952,12650]))@((r[k]+r[(k+1)%4])/2-np.array([13952,12650])));a,b=r[best],r[(best+1)%4];n_=(a+b)/2-c;n_/=np.hypot(*n_);tt=(b-a)/math.dist(a,b);s=np.clip((np.array([13926,12639])-a)@tt,10,math.dist(a,b)-10);w,v=20,17;m=a+tt*s;cc=m-n_*v/2
R_=Polygon([m+tt*w/2+n_*3,m-tt*w/2+n_*3,m-tt*w/2-n_*v,m+tt*w/2-n_*v]);rest=[g for g in getattr(B.difference(R_.buffer(.05)),'geoms',[B.difference(R_.buffer(.05))]) if g.area>30];i,j=Q[2];L_=tile(i,j)['b']
for g in rest:
    k=np.round((np.array(g.simplify(.3).exterior.coords)[:-1]-[i*W,j*W])*4).astype(int);dv=np.vstack([k[:1],np.diff(k,axis=0)]);L_.append([Q[1][0],0,len(k)]+dv.ravel().tolist())
L_[:]=[z for z in L_ if z is not Q[1]];put(cc[0],cc[1],[11,round(math.atan2(-n_[1],n_[0]),3),w,v,12.5,2.6,11]);print('town hall',cc.round(),len(rest))
P=Polygon(next(p for t,p in PL if t.get('name')=='Puente Viejo'));drop(P)
for p,q,k in houses(13738,13024,30):
    if p.intersection(P).area>60:tile(*k)['b']=[v for v in tile(*k)['b'] if v is not q];print('bridge block out',round(p.area))
put(13738,13023.6,[10,-2.169,64.4,6.6,.2]);put(19029.9,6538.3,[12,2.778]);put(13639,12614,[14,.5,26,18])
for i,j in [(6,6)]:
    for q in tile(i,j)['m']:
        if q[0]==1 and abs(q[1]-1661.4)<2:q[:]=[13,q[1],q[2],q[3],6.8,33]
for (i,j),d in J.items():
    if d:json.dump(d,open(f'{R}{i}_{j}.json','w'),separators=(',',':'))
# Bilbao: Guggenheim from its surveyed volumes, Arriaga and La Concordia from their plans
i,j=17,2;L_=tile(i,j)['b'];BL=json.load(open('/tmp/bil.json'))
def ring(q):
    X=Z=0;P=[]
    for t in range(3,3+q[2]*2,2):X+=q[t];Z+=q[t+1];P.append((X/4+i*W,Z/4+j*W))
    return P
def simp(p,e):return np.array(Polygon(p).buffer(0).simplify(e).exterior.coords)[:-1]
G=Polygon(next(p for t,p in BL if t.get('name')=='Bilboko Guggenheim museoa' and len(p)>4)).buffer(0);parts=[];gx,gz=34940,4600
for q in list(L_):
    p=Polygon(ring(q)).buffer(0)
    if p.intersection(G.buffer(1)).area>.8*p.area and q[2]>4 or p.intersection(G).area>.6*G.area:
        L_.remove(q);c=p.centroid;rm=p.minimum_rotated_rectangle;box=p.area/rm.area>.86;big=p.area>.6*G.area
        parts.append([11 if big else round(q[0]/10*.98,1),0 if big else (1 if box and p.area<900 else 2)]+[round(float(v),1) for a in simp(ring(q),1.1 if not big else .7) for v in (a[0]-gx,a[1]-gz)])
put(gx,gz,[15,0,parts]);print('guggenheim',len(parts))
for name,kind,h in (('Arriaga antzokia',16,15),('Bilbao La Concordia',17,11)):
    P=Polygon(next(p for t,p in BL if t.get('name')==name and len(p)>4)).buffer(0);c=P.centroid
    for q in list(L_):
        p=Polygon(ring(q)).buffer(0)
        if p.intersection(P).area>.45*min(p.area,P.area):L_.remove(q);print(name,'out',round(p.area),round(P.area))
    put(c.x,c.y,[kind,0,h,[round(float(v),1) for a in simp(P.exterior.coords,.9) for v in (a[0]-c.x,a[1]-c.y)]])
json.dump(J[17,2],open(f'{R}17_2.json','w'),separators=(',',':'))
# garages and passages: where a short tunnel goes in under a house, on the face of the house
v=json.load(open('/home/claude/feve/data/via.json'));O_=[]
for q in v['h']:
    if q[2]!=2:continue
    pts=[(q[a],q[a+1]) for a in range(3,len(q),3)];l=LineString(pts) if len(pts)>1 else None
    if l is None or l.length>=80 or l.length<5:continue
    for e in (0,1):
        a,b=(pts[0],pts[1]) if e==0 else (pts[-1],pts[-2]);ln=LineString([a]+(pts[1:] if e==0 else pts[-2::-1]))
        for p,_,_ in houses(a[0],a[1],9):
            x=ln.intersection(p.exterior)
            if x.is_empty:
                continue
            k=min(getattr(x,'geoms',[x]),key=lambda g:ln.project(g if g.geom_type=='Point' else g.centroid));k=k if k.geom_type=='Point' else k.centroid
            if ln.project(k)>9:continue
            C_=list(p.exterior.coords);s=min(range(len(C_)-1),key=lambda n:LineString(C_[n:n+2]).distance(k));A,B=np.array(C_[s]),np.array(C_[s+1]);t=(B-A)/np.hypot(*(B-A));nn=np.array([t[1],-t[0]]);nn=nn if not p.contains(Point(k.x+nn[0]*.4,k.y+nn[1]*.4)) else -nn
            wd=min(q[0],5.4,np.hypot(*(B-A))-1)
            if wd>2:O_.append([round(k.x+nn[0]*.05,1),round(k.y+nn[1]*.05,1),round(math.atan2(nn[0],nn[1]),3),round(float(wd),1),2.7 if wd<4.5 else 3.4]);break
K_=[]
for o in O_:
    if all(math.dist(o[:2],k[:2])>3 for k in K_):K_.append(o)
v['g']=K_;json.dump(v,open('/home/claude/feve/data/via.json','w'),separators=(',',':'),ensure_ascii=False);print('garages',len(K_),K_[:12])
