#!/usr/bin/env python3
"""SignaLink V5: refined unified-skinned stylized torso, fingers and signed-safe clips.
Procedural approximation of approved friendly look; not a validated LSB signer.
Requires numpy, scipy, scikit-image, trimesh and local V3 source module/textures.
"""
from pathlib import Path
import argparse, hashlib, json, math
import numpy as np
import trimesh
from scipy.spatial.transform import Rotation
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
import build_signalink_avatar_v3 as base
from avatar_head import create_head, create_ear, head_surface, face_features, jaw_delta
from avatar_hair import build_hair

GLB=base.GLB
CENTER = {'Hips':(0,.96,0),'Spine':(0,1.15,0),'Chest':(0,1.42,0), 'Neck':(0,1.585,.015),'Head':(0,1.69,.025)}

# Add glTF skinned meshes with normalized four-bone weighting and optional UVs.
def mesh_weighted(self,name,m,material,joints,weights,uv=None,morphs=None,vertex_colors=None):
    vv=np.asarray(m.vertices,np.float32);ff=np.asarray(m.faces,np.uint32).ravel()
    weights=np.asarray(weights,np.float32)
    assert weights.shape==(len(vv),4)
    assert len(vv)==len(weights)==len(joints)
    assert np.allclose(weights.sum(axis=1),1,atol=.0001)
    joints=np.asarray(joints,np.uint16).copy()
    joints[weights==0]=0
    attr={'POSITION':self.acc(vv,'VEC3',target=34962,extrema=True),
          'NORMAL':self.acc(np.asarray(m.vertex_normals,np.float32),'VEC3',target=34962),
          'JOINTS_0':self.acc(joints,'VEC4',5123,target=34962),
          'WEIGHTS_0':self.acc(weights,'VEC4',target=34962)}
    if uv is not None:attr['TEXCOORD_0']=self.acc(np.asarray(uv,np.float32),'VEC2',target=34962)
    if vertex_colors is not None:
        color=np.asarray(vertex_colors,np.float32)
        assert color.shape==(len(vv),4)
        attr['COLOR_0']=self.acc(color,'VEC4',target=34962)
    mi=len(self.doc['meshes'])
    primitive={'attributes':attr,'indices':self.acc(ff,'SCALAR',5125,target=34963),'material':material,'mode':4}
    record={'name':name,'primitives':[primitive]}
    if morphs:
        primitive['targets']=[]
        record['weights']=[0.0]*len(morphs)
        record['extras']={'morphNames':list(morphs.keys()),'linguisticValidation':'none'}
        for morph_name,delta in morphs.items():
            delta=np.asarray(delta,dtype=np.float32)
            assert delta.shape==vv.shape,(morph_name,delta.shape,vv.shape)
            target=m.copy();target.vertices=np.asarray(m.vertices)+delta
            normal_delta=np.asarray(target.vertex_normals,np.float32)-np.asarray(m.vertex_normals,np.float32)
            primitive['targets'].append({'POSITION':self.acc(delta,'VEC3',target=34962,extrema=True),
                                        'NORMAL':self.acc(normal_delta,'VEC3',target=34962)})
    self.doc['meshes'].append(record)
    return mi
GLB.mesh_weighted=mesh_weighted

def mix_smin(a,b,k):
    if k<=0:return np.minimum(a,b)
    h=np.maximum(k-np.abs(a-b),0)/k
    return np.minimum(a,b)-h*h*k/4

def capsule_sdf(xx,yy,zz,a,b,rad):
    a=np.asarray(a);b=np.asarray(b)
    px=xx-a[0];py=yy-a[1];pz=zz-a[2]
    ba=b-a;div=np.dot(ba,ba)
    t=np.clip((px*ba[0]+py*ba[1]+pz*ba[2])/div,0,1)
    return np.sqrt((px-t*ba[0])**2+(py-t*ba[1])**2+(pz-t*ba[2])**2)-rad

def tapered_capsule_sdf(xx,yy,zz,a,b,radius_start,radius_end):
    a=np.asarray(a);b=np.asarray(b)
    px=xx-a[0];py=yy-a[1];pz=zz-a[2]
    ba=b-a;div=np.dot(ba,ba)
    t=np.clip((px*ba[0]+py*ba[1]+pz*ba[2])/div,0,1)
    radius=radius_start+(radius_end-radius_start)*t
    return np.sqrt((px-t*ba[0])**2+(py-t*ba[1])**2+(pz-t*ba[2])**2)-radius

def ellipsoid_sdf(xx,yy,zz,c,r):
    # Conservative approximate signed distance; sufficient for stylized surfaces.
    return (np.sqrt(((xx-c[0])/r[0])**2+((yy-c[1])/r[1])**2+((zz-c[2])/r[2])**2)-1)*min(r)

def organic_jacket(res=.0095):
    limits=[(-.72,.72),(.74,1.63),(-.29,.51)]
    axis=[np.arange(low,high+res/2,res,dtype=np.float32) for low,high in limits]
    x,y,z=axis
    xx=x[:,None,None];yy=y[None,:,None];zz=z[None,None,:]
    # Tailored elliptical torso with a flat jacket hem rather than a round balloon.
    rx=np.interp(yy.ravel(),[.78,.84,.95,1.12,1.34,1.44,1.54,1.60],[.294,.303,.324,.340,.358,.357,.247,.12]).reshape(yy.shape)
    rz=np.interp(yy.ravel(),[.78,.90,.96,1.12,1.35,1.48,1.59],[.140,.148,.157,.166,.172,.150,.085]).reshape(yy.shape)
    zcenter=np.interp(yy.ravel(),[.78,.95,1.2,1.56],[.005,.005,0,-.03]).reshape(yy.shape)
    field=(np.sqrt((xx/rx)**2+((zz-zcenter)/rz)**2)-1)*.17
    # Upper chest rounds into clavicle but keeps a narrow neck.
    field=mix_smin(field,ellipsoid_sdf(xx,yy,zz,(0,1.465,-.01),(.319,.102,.137)),.020)
    # soft shoulders and bent sleeves are inside same closed continuous jacket shell
    for s in (-1,1):
        shoulder=(s*.395,1.445,-.012)
        elbow=(s*.555,1.155,.038)
        wrist=(s*.505,1.345,.285)
        # A sloped clavicle/trapezius bridge joins the neck opening to the
        # deltoid, avoiding a pinched valley above the upper chest.
        field=mix_smin(field,tapered_capsule_sdf(xx,yy,zz,(s*.085,1.525,-.015),shoulder,.048,.074),.026)
        # Deltoid cap slopes from the clavicle into the sleeve instead of
        # making the shoulder a round ball attached to a straight arm tube.
        field=mix_smin(field,tapered_capsule_sdf(xx,yy,zz,(s*.325,1.485,-.01),(s*.475,1.385,.035),.098,.080),.028)
        field=mix_smin(field,ellipsoid_sdf(xx,yy,zz,shoulder,(.106,.088,.100)),.040)
        field=mix_smin(field,tapered_capsule_sdf(xx,yy,zz,shoulder,elbow,.092,.081),.036)
        sleeve_end=np.asarray(wrist)-(np.asarray(wrist)-np.asarray(elbow))/np.linalg.norm(np.asarray(wrist)-np.asarray(elbow))*.034
        field=mix_smin(field,tapered_capsule_sdf(xx,yy,zz,elbow,sleeve_end,.086,.069),.032)
    # cropped flat bottom, high neck clearance
    field=np.maximum(field,.78-yy)
    field=np.maximum(field,yy-1.59)
    vertices,faces,normals,_=marching_cubes(field,level=0,spacing=(res,res,res))
    vertices+=np.array([axis[0][0],axis[1][0],axis[2][0]])
    mesh=trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
    # Mild nonshrinking smoothing reduces Marching Cubes facets without changing silhouette.
    trimesh.smoothing.filter_taubin(mesh,lamb=.38,nu=.40,iterations=3)
    if mesh.volume<0:mesh.invert()
    return mesh

def sdf_box(xx,yy,zz,c,r,rounding):
    px=np.abs(xx-c[0])-r[0];py=np.abs(yy-c[1])-r[1];pz=np.abs(zz-c[2])-r[2]
    return np.sqrt(np.maximum(px,0)**2+np.maximum(py,0)**2+np.maximum(pz,0)**2)+np.minimum(np.maximum(px,np.maximum(py,pz)),0)-rounding

FINGERS={
    'Little':(-.074,[.044,.039,.031]),
    'Ring':(-.024,[.055,.045,.034]),
    'Middle':(.024,[.066,.052,.039]),
    'Index':(.078,[.057,.046,.035]),
}
FINGER_SPLAY={'Little':-.025,'Ring':-.010,'Middle':.008,'Index':.022}
THUMB_LENGTHS=(.055,.046,.039)

def handshape(curls,thumb,spread=None,thumb_spread=0.,wrist=(0.,0.,0.)):
    return {'curls':dict(zip(('Little','Ring','Middle','Index'),curls)),
            'thumb':thumb,'spread':spread or {},'thumbSpread':thumb_spread,'wrist':wrist}

# Visual-only posture studies transcribed from the reference chart. Values are
# joint targets for inspection, not validated LSB ground truth.
LETTER_HANDSHAPE_STUDIES={
    'A':handshape((.92,.92,.92,.92),.04,thumb_spread=-.08),
    'B':handshape((0.,0.,0.,0.),.64,thumb_spread=.02),
    'C':handshape((.34,.32,.30,.28),.26),
    'D':handshape((.94,.94,.94,0.),.32,thumb_spread=.12),
    'E':handshape((.72,.70,.68,.66),.62),
    'F':handshape((0.,0.,0.,.58),.32,{'Middle':-.08,'Index':.08},.24),
    'G':handshape((.94,.94,.94,0.),.52,thumb_spread=.15,wrist=(0.,.52,0.)),
    'H':handshape((.94,.94,0.,0.),.52,{'Middle':-.035,'Index':.035},.08,wrist=(0.,.36,0.)),
    'I':handshape((0.,.94,.94,.94),.92,thumb_spread=.02),
    'K':handshape((.94,.94,0.,0.),.18,{'Middle':-.13,'Index':.13},-.18),
    'L':handshape((.94,.94,.94,0.),.04,thumb_spread=-.30),
    'M':handshape((.94,.94,.94,.94),.78,thumb_spread=.08),
    # N shares a closed-finger silhouette with M in this low-resolution chart;
    # the reduced thumb curl is only a visual distinction, not validated LSB.
    'N':handshape((.94,.94,.94,.94),.60,thumb_spread=.04),
    'O':handshape((.48,.44,.40,.36),.25),
    'P':handshape((.94,.94,.94,0.),.48,thumb_spread=.12,wrist=(.42,.12,0.)),
    'Q':handshape((.94,.94,.94,0.),.56,thumb_spread=.12,wrist=(.24,.28,0.)),
    'R':handshape((.94,.94,.08,.08),.62,{'Middle':-.10,'Index':.10},.04),
    'S':handshape((.96,.96,.96,.96),.06,thumb_spread=-.04),
    'T':handshape((.96,.96,.96,.96),.62,thumb_spread=.02),
    'U':handshape((.94,.94,0.,0.),.46,{'Middle':-.025,'Index':.025},.08),
    'V':handshape((.94,.94,0.,0.),.42,{'Middle':-.22,'Index':.22},.06),
    'W':handshape((.94,0.,0.,0.),.54,{'Ring':-.16,'Middle':0.,'Index':.16},.08),
    'X':handshape((.94,.94,.94,.52),.34,thumb_spread=.04),
    'Y':handshape((0.,.94,.94,.94),.04,thumb_spread=.48),
}

def organic_hand(wrist,side,res=.0037):
    sx=-1 if side=='Left' else 1
    # Geometry constructed in LOCAL hand coordinates; positioned at the world bind pose.
    bounds=[(-.205,.205),(-.090,.345),(-.095,.115)]
    grids=[np.arange(a,b+res/2,res,dtype=np.float32) for a,b in bounds]
    xx=grids[0][:,None,None];yy=grids[1][None,:,None];zz=grids[2][None,None,:]
    sdf=ellipsoid_sdf(xx,yy,zz,(0,.071,.027),(.090,.112,.044))
    sdf=mix_smin(sdf,ellipsoid_sdf(xx,yy,zz,(0,.112,.023),(.096,.069,.041)),.020)
    sdf=mix_smin(sdf,ellipsoid_sdf(xx,yy,zz,(0,.008,.026),(.054,.056,.039)),.016)
    segments={}
    for fname,(x,lns) in FINGERS.items():
        x=x*(-sx)
        splay=FINGER_SPLAY[fname]*(-sx)
        pt=np.array([x,.137,.025]);q=[];length_total=sum(lns)
        for k,L in enumerate(lns):
            nxt=pt+np.array([splay*L/length_total,L,0])
            rad=(.0195 if fname!="Little" else .0180)*(.94**k)
            sdf=mix_smin(sdf,tapered_capsule_sdf(xx,yy,zz,pt,nxt,rad,rad*.94),.0025 if k>0 else .009)
            q.append((pt.copy(),nxt.copy()));pt=nxt
        segments[fname]=q
    # thumb splays toward thumb side, as in existing V3 pose
    tx=-sx
    pt=np.array([tx*.072,.052,.035]);q=[]
    for k,L in enumerate(THUMB_LENGTHS):
        direction=np.array([tx*(.68 if k==0 else .51),(.73 if k==0 else .86),(.11 if k==0 else 0.)]);direction/=np.linalg.norm(direction)
        nxt=pt+L*direction
        sdf=mix_smin(sdf,capsule_sdf(xx,yy,zz,pt,nxt,.022*(.88**k)),.012 if k==0 else .007)
        q.append((pt.copy(),nxt.copy()));pt=nxt
    segments['Thumb']=q
    vv,ff,_,_=marching_cubes(sdf,0,spacing=(res,res,res))
    vv+=np.array([t[0] for t in grids]);vv+=np.asarray(wrist)
    m=trimesh.Trimesh(vertices=vv,faces=ff,process=False)
    trimesh.smoothing.filter_taubin(m,lamb=.38,nu=.40,iterations=4)
    if m.volume<0:m.invert()
    return m,segments

def dist_segment(vertices,a,b):
    a=np.asarray(a);v=np.asarray(b)-a;p=vertices-a
    t=np.clip((p@v)/max(v@v,1e-7),0,1)
    return np.linalg.norm(p-t[:,None]*v,axis=1)

def smoothstep(x):
    x=np.clip(x,0,1);return x*x*(3-2*x)

def anatomical_neck_mesh(segments=96):
    """Closed quad-flow neck with shallow integrated SCM bands, Y-up/+Z-front."""
    control_y=np.array([1.497,1.520,1.550,1.585,1.620,1.655])
    radius_x=PchipInterpolator(control_y,[.073,.070,.065,.061,.062,.068])
    radius_z=PchipInterpolator(control_y,[.075,.072,.063,.059,.061,.065])
    center_z=PchipInterpolator(control_y,[.008,.010,.012,.015,.018,.020])
    rows=np.unique(np.r_[np.linspace(control_y[0],control_y[-1],19),control_y])
    phi=np.arange(segments)*2*np.pi/segments
    sin_phi=np.sin(phi);cos_phi=np.cos(phi)
    vertices=[]
    for y in rows:
        rx=float(radius_x(y));rz=float(radius_z(y));cz=float(center_z(y))
        x=rx*sin_phi;z=cz+rz*cos_phi
        front=np.maximum(cos_phi,0.)**.65
        activation=smoothstep((y-1.505)/.027)*smoothstep((1.660-y)/.027)
        center_x=.017+.036*smoothstep((y-1.515)/.140)
        ridge=.0024*np.exp(-((np.abs(x)-center_x)/.010)**2)
        edge_hollow=.0008*np.exp(-((np.abs(x)-(center_x+.014))/.008)**2)
        z+=(ridge-edge_hollow)*front*activation
        # A low, broad laryngeal plane keeps the frontal neck from reading as a tube.
        larynx=.0010*np.exp(-(x/.020)**2-((y-1.568)/.034)**2)*front
        z+=larynx
        vertices.extend(np.column_stack((x,np.full(segments,y),z)))
    faces=[]
    for row in range(len(rows)-1):
        lower=row*segments;upper=lower+segments
        for j in range(segments):
            nxt=(j+1)%segments
            a=lower+j;b=lower+nxt;c=upper+j;d=upper+nxt
            faces.extend(([a,b,c],[b,d,c]))
    bottom=len(vertices);vertices.append((0.,rows[0],float(center_z(rows[0]))))
    top=len(vertices);vertices.append((0.,rows[-1],float(center_z(rows[-1]))))
    for j in range(segments):
        nxt=(j+1)%segments
        faces.extend(([bottom,lower-(len(rows)-2)*segments+nxt,lower-(len(rows)-2)*segments+j],
                      [top,(len(rows)-1)*segments+j,(len(rows)-1)*segments+nxt]))
    mesh=trimesh.Trimesh(vertices=np.asarray(vertices),faces=np.asarray(faces),process=True)
    if mesh.volume<0:mesh.invert()
    mesh.metadata['topology']={'closed_surface':True,'cross_section_rows':len(rows),'segments_per_row':segments,'integrated_scm_bands':2}
    return mesh

def weight_packed(rows,total):
    # rows: list[(bone_index, array or scalar)]
    num=len(rows[0][1])
    dense=np.zeros((num,total),dtype=np.float32)
    for idx,w in rows:dense[:,idx]+=w
    selected=np.argsort(dense,axis=1)[:,-4:][:,::-1]
    weights=np.take_along_axis(dense,selected,axis=1)
    weights/=np.maximum(np.sum(weights,axis=1,keepdims=True),1e-9)
    return selected.astype(np.uint16),weights.astype(np.float32)

def jacket_weights(m,idx,total):
    p=np.asarray(m.vertices);x,y,z=p.T;ax=np.abs(x)
    # Local contributions: trunk/chest/spine and both arm segments.
    hi=smoothstep((y-1.10)/.32)
    trunk=np.clip(1-smoothstep((ax-.30)/.225),0.008,1)
    weights=[(idx['Spine'],trunk*(1-hi)),(idx['Chest'],trunk*hi)]
    for side in ('Left','Right'):
        sign=-1 if side=='Left' else 1
        correct=smoothstep((sign*x-.20)/.20)
        a=np.array([sign*.395,1.465,-.012]);b=np.array([sign*.555,1.155,.038]);c=np.array([sign*.505,1.345,.285])
        d1=dist_segment(p,a,b);d2=dist_segment(p,b,c)
        a1=np.exp(-(d1/.17)**2);a2=np.exp(-(d2/.14)**2)
        arm=smoothstep((ax-.28)/.18)*correct
        weights.append((idx[side+'Clavicle'],arm*.24*np.exp(-((p-a)**2).sum(axis=1)/.013)))
        weights.append((idx[side+'UpperArm'],arm*a1*.94))
        weights.append((idx[side+'LowerArm'],arm*a2*.97))
        weights.append((idx[side+'Hand'],arm*smoothstep((z-.25)/.11)*.35))
    return weight_packed(weights,total)

def hand_weights(mesh,world_wrist,side,indices,total,segments):
    p=mesh.vertices-np.asarray(world_wrist);num=len(p);x,y,z=p.T
    # Assign each finger to its closest centerline, then blend only across its
    # own joints. Palm influence fades at the knuckle instead of leaking to tips.
    names=list(segments)
    distance=np.column_stack([np.min(np.column_stack([dist_segment(p,a,b) for a,b in segments[f]]),axis=1) for f in names])
    nearest=np.argmin(distance,axis=1)
    dense=np.zeros((num,total),np.float32)
    dense[:,indices[side+'Hand']]=1
    for fi,fname in enumerate(names):
        segs=segments[fname]
        direction=(segs[-1][1]-segs[0][0]);direction/=np.linalg.norm(direction)
        along=(p-segs[0][0])@direction
        lengths=np.array([np.linalg.norm(b-a) for a,b in segs])
        starts=np.r_[0,np.cumsum(lengths)[:-1]]
        gate=smoothstep((along+.018)/.040)*(nearest==fi)
        dense[:,indices[side+'Hand']]-=gate
        # At each joint use a narrow, continuous blend; distal tips remain rigid.
        transfer=[smoothstep((along-starts[k]+.010)/.020) for k in (1,2)]
        influences=[1-transfer[0],transfer[0]*(1-transfer[1]),transfer[1]]
        for k,weight in enumerate(influences):
            suffix=(['Metacarpal','Proximal','Distal'] if fname=='Thumb' else ['Proximal','Intermediate','Distal'])[k]
            dense[:,indices[side+fname+suffix]]+=gate*weight
    return weight_packed([(i,dense[:,i]) for i in range(total)],total)

def refined_face_mesh():
    return create_head()

def centered_from_world(n,g,world_parent):
    """Attach world-space rest mesh below animated parent via inverse rest translation."""
    return g.node(n,parent=world_parent,t=tuple(-g.world(world_parent)[:3,3]))

def build(out,res=.0095):
    out=Path(out);g=GLB();g.doc['asset']['generator']='SignaLink V5.32 balanced facial feature proportions'
    mat_skin=g.material('Matte warm skin','#EAA47E',.60)
    mat_nose=g.material('Warm softly sculpted nose','#D99070',.90)
    mat_hair=g.material('Deep charcoal hair','#252932',.52)
    mat_hair_mid=g.material('Hair layered locks','#22262d',.75)
    mat_jacket=g.material('Uniform teal PBR blazer','#087B80',.83)
    mat_lapel=g.material('Tailored teal lapels','#0A7479',.82)
    mat_cuff=g.material('White tailored cuffs','#F5F8F7',.85)
    mat_iris=g.material('Warm brown glossy eye','#63412E',.38)
    mat_white=g.material('Eye sclera','#FFFAF1',.48)
    mat_lip=g.material('Soft lips','#AD5C52',.76)
    mat_mouth=g.material('Mouth interior','#572D30',.9)
    mat_rim=g.material('Soft dark iris rim','#382B26',.42)
    mat_pupil=g.material('Pupil','#171311',.60)
    mat_nostril=g.material('Subtle nostril shade','#975D48',.85)
    root=g.node('AvatarRoot')
    nodes={}
    def bone(name,parent,xyz):
        p=np.array([0,0,0]) if parent==root else g.world(parent)[:3,3]
        n=g.node(name,parent=parent,t=np.asarray(xyz)-p)
        nodes[name]=n;return n
    hips=bone('Hips',root,CENTER['Hips'])
    spine=bone('Spine',hips,CENTER['Spine'])
    chest=bone('Chest',spine,CENTER['Chest'])
    neck=bone('Neck',chest,CENTER['Neck'])
    head=bone('Head',neck,CENTER['Head'])
    finger_lengths={key:np.array(value[1]) for key,value in FINGERS.items()}
    hands={}; world_wrist={};fingers={}
    for side,sgn in [('Left',-1),('Right',1)]:
        clav=bone(side+'Clavicle',chest,(sgn*.27,1.49,-.012))
        upper=bone(side+'UpperArm',clav,(sgn*.395,1.465,-.012))
        lower=bone(side+'LowerArm',upper,(sgn*.555,1.155,.038))
        wrist=(sgn*.505,1.345,.285)
        hand=bone(side+'Hand',lower,wrist)
        world_wrist[side]=np.asarray(wrist)
        fingers[side]={}
        for fname,(x,lns) in FINGERS.items():
            x=x*(-sgn)
            previous=hand;parts=[];cum=0;offset=0;length_total=float(np.sum(lns))
            for k,L in enumerate(lns):
                name=side+fname+['Proximal','Intermediate','Distal'][k]
                if k:
                    offset+=FINGER_SPLAY[fname]*(-sgn)*lns[k-1]/length_total
                xyz=np.asarray(wrist)+[x+offset,.137+cum,.025]
                nd=bone(name,previous,xyz);previous=nd;parts.append(nd);cum+=L
            fingers[side][fname]=parts
        previous=hand;cum=np.zeros(3);pt=np.array([-sgn*.072,.052,.035])
        parts=[]
        for k,L in enumerate(THUMB_LENGTHS):
            direction=np.array([-sgn*(.68 if k==0 else .51),(.73 if k==0 else .86),(.11 if k==0 else 0)]);direction/=np.linalg.norm(direction)
            nd=bone(side+'Thumb'+['Metacarpal','Proximal','Distal'][k],previous,np.asarray(wrist)+pt)
            previous=nd;parts.append(nd);pt=pt+L*direction
        fingers[side]['Thumb']=parts
        hands[side]=hand
    rig=[nodes[n] for n in nodes]
    idcs={name:i for i,name in enumerate(nodes.keys())};total=len(rig)
    bind=np.asarray([np.linalg.inv(g.world(j)).T.reshape(16) for j in rig],dtype=np.float32)
    skin_i=len(g.doc['skins'])
    g.doc['skins'].append({'name':'SignaLink_FullBodySkin','skeleton':hips,'joints':rig,'inverseBindMatrices':g.acc(bind,'MAT4')})

    # One smoothly unified surface for torso AND both sleeves; NO rigid sleeve meshes.
    jacket=organic_jacket(res)
    ji,jw=jacket_weights(jacket,idcs,total)
    mi=g.mesh_weighted('ContinuousBlazerBodySleeves',jacket,mat_jacket,ji,jw)
    g.node('Body_SkinnedJacketSleeves',parent=root,mesh=mi,skin=skin_i)

    # A narrow three-dimensional lapel seam follows the cloth front silhouette.
    # Shirt, collar and lapels follow the torso surface with a small separation;
    # every garment component is weighted into the same full-body skin.
    def torso_front(x,y):
        rx=float(np.interp(y,[.78,.84,.95,1.12,1.34,1.44,1.54,1.60],[.294,.303,.324,.340,.358,.357,.247,.12]))
        rz=float(np.interp(y,[.78,.90,.96,1.12,1.35,1.48,1.59],[.140,.148,.157,.166,.172,.150,.085]))
        return rz*np.sqrt(max(.02,1-(x/rx)**2))+.008
    shirt_vertices=[];shirt_faces=[]
    for row,y in enumerate(np.linspace(.785,1.515,18)):
        width=float(np.interp(y,[.785,1.2,1.515],[.069,.057,.052]))
        for x in np.linspace(-width,width,9):shirt_vertices.append((x,y,torso_front(x,y)+.003))
        if row:
            for k in range(8):
                a=(row-1)*9+k;b=a+9;shirt_faces.extend([[a,b,a+1],[a+1,b,b+1]])
    shirt=trimesh.Trimesh(vertices=shirt_vertices,faces=shirt_faces,process=False)
    hi=smoothstep((shirt.vertices[:,1]-1.05)/.4)
    ji,jw=weight_packed([(idcs['Spine'],1-hi),(idcs['Chest'],hi)],total)
    mi=g.mesh_weighted('TailoredWhiteShirt',shirt,mat_cuff,ji,jw)
    g.node('Shirt_SkinnedMesh',parent=root,mesh=mi,skin=skin_i)
    for sign,side in [(-1,'Left'),(1,'Right')]:
        xy=[(.007,1.525),(.078,1.540),(.065,1.455)]
        v=np.asarray([(sign*x,y,torso_front(x,y)+.009) for x,y in xy])
        m=trimesh.Trimesh(vertices=v,faces=[[0,1,2]],process=False)
        ji,jw=weight_packed([(idcs['Chest'],np.ones(len(v)))],total)
        mi=g.mesh_weighted(side+'ShirtCollar',m,mat_cuff,ji,jw)
        g.node(side+'_SkinnedCollar',parent=root,mesh=mi,skin=skin_i)
    button=base.ellipsoid((.047,.995,torso_front(.047,.995)+.010),(.011,.011,.0045),2)
    ji,jw=weight_packed([(idcs['Spine'],np.ones(len(button.vertices)))],total)
    mi=g.mesh_weighted('BlazerButton',button,mat_lapel,ji,jw)
    g.node('Button_SkinnedMesh',parent=root,mesh=mi,skin=skin_i)
    for s,side in [(-1,'Left'),(1,'Right')]:
        # ribbon extending from neck to chest. Two vertices per row.
        centers=[(.143,1.50),(.170,1.43),(.175,1.36),(.174,1.30)]
        vv=[];ff=[]
        for x,y in centers:
            for dx in (-.0045,.0045):
                xx=x+dx
                vv.append([s*xx,y,torso_front(xx,y)])
        for k in range(len(centers)-1):
            a=k*2;ff.extend([(a,a+1,a+2),(a+1,a+3,a+2)])
        shape=trimesh.Trimesh(vertices=np.asarray(vv),faces=np.asarray(ff),process=False)
        chestweight=np.clip((np.asarray(vv)[:,1]-1.02)/.42,.55,.98).astype(np.float32)
        ids,w=weight_packed([(idcs['Chest'],chestweight),(idcs['Spine'],1-chestweight)],total)
        meshid=g.mesh_weighted(side+'_LapelEdge',shape,mat_jacket,ids,w)
        g.node(side+'_SkinnedLapelEdge',parent=root,mesh=meshid,skin=skin_i)

    # Broad, thin lapel panels sit just above the fabric surface so the jacket
    # reads as tailored at normal viewing size instead of as two piping lines.
    for sign,side in [(-1,'Left'),(1,'Right')]:
        outline=[(.060,1.505),(.137,1.515),(.238,1.405),(.118,1.035)]
        front=np.asarray([[sign*x,y,torso_front(x,y)+.008] for x,y in outline],dtype=np.float32)
        center=np.mean(front,axis=0);back=front.copy();back[:,2]-=.006
        back_center=center.copy();back_center[2]-=.006
        vertices=np.vstack((front,center,back,back_center))
        faces=[]
        for k in range(4):
            nxt=(k+1)%4
            faces.extend(([k,nxt,4],[5+nxt,5+k,9],[k,5+k,5+nxt],[k,5+nxt,nxt]))
        panel=trimesh.Trimesh(vertices=vertices,faces=np.asarray(faces),process=True)
        panel.fix_normals()
        panel_weight=np.clip((vertices[:,1]-1.02)/.42,.55,.98).astype(np.float32)
        ids,w=weight_packed([(idcs['Chest'],panel_weight),(idcs['Spine'],1-panel_weight)],total)
        panel_id=g.mesh_weighted(side+'_TailoredLapelPanel',panel,mat_lapel,ids,w)
        g.node(side+'_SkinnedTailoredLapelPanel',parent=root,mesh=panel_id,skin=skin_i)

    # No second jacket shell: source of V3/V4 surface intersections removed.

    # Hands consist of continuous watertight fingers and palm, not segmented capsules.
    for side in ('Left','Right'):
        hand_mesh,segs=organic_hand(world_wrist[side],side)
        hji,hjw=hand_weights(hand_mesh,world_wrist[side],side,idcs,total,segs)
        handmi=g.mesh_weighted(side+'_AnatomicContinuousHand',hand_mesh,mat_skin,hji,hjw)
        g.node(side+'_SkinnedHandMesh',parent=root,mesh=handmi,skin=skin_i)
        # Cuff is also weighted to forearm and hand so it follows both joints.
        w=world_wrist[side];prev=np.asarray([(-1 if side=='Left' else 1)*.555,1.155,.038])
        # Compact tubular shirt cuff following forearm orientation instead of
        # a large capsule, which looked like a detached white ball at the wrist.
        direction=(w-prev)/np.linalg.norm(w-prev)
        cuff_mesh=trimesh.creation.cylinder(radius=.067,height=.047,sections=32)
        cuff_mesh.apply_transform(trimesh.geometry.align_vectors([0,0,1], direction))
        cuff_mesh.apply_translation(w-direction*.025)
        along=(np.asarray(cuff_mesh.vertices)-w)@direction
        t=smoothstep((along+.047)/.042)
        cji,cjw=weight_packed([(idcs[side+'LowerArm'],1-t),(idcs[side+'Hand'],t)],total)
        mi=g.mesh_weighted(side+'_Cuff',cuff_mesh,mat_cuff,cji,cjw)
        g.node(side+'_SkinnedCuff',parent=root,mesh=mi,skin=skin_i)

    # Neck skinned from chest -> neck -> head. Face, hair and eyes share head control.
    neck_mesh=anatomical_neck_mesh()
    v=neck_mesh.vertices[:,1];h=smoothstep((v-1.52)/.125)
    ni,nw=weight_packed([(idcs['Chest'],.3*(1-h)),(idcs['Neck'],.7*np.ones(len(v))),(idcs['Head'],.3*h)],total)
    mi=g.mesh_weighted('NeckSkinSmooth',neck_mesh,mat_skin,ni,nw)
    g.node('Neck_SkinnedMesh',parent=root,mesh=mi,skin=skin_i)
    # Every visible facial feature follows the same Head skin transform. Actual
    # geometry replaces the old illustration that duplicated ears/hair on the skull.
    facial_morph_names=['BrowLiftTechnical','CheekSmileTechnical','EyeBlinkTechnical','MouthOpenTechnical']
    facial_nodes={name:[] for name in facial_morph_names}
    # Scale every facial and rigid head detail around the rig's head pivot;
    # the bones, bind matrices and animation tracks remain in their original space.
    head_pivot=np.asarray(CENTER['Head'],dtype=float)
    head_scale=.94
    def resize_head_mesh(mesh,preserve_normals=False):
        # The head scale is uniform, so the facial surface's analytic vertex
        # normals remain valid. Preserve them for that mesh because Trimesh
        # invalidates its normal cache when vertex positions change. Other
        # pieces recalculate their normals from their transformed geometry.
        normals=np.asarray(mesh.vertex_normals,dtype=np.float64).copy() if preserve_normals else None
        mesh.vertices=head_pivot+(np.asarray(mesh.vertices)-head_pivot)*head_scale
        mesh.vertices[:,1]+=.025
        if normals is not None:mesh.vertex_normals=normals
        return mesh
    def feature(name,m,material,morph_index=None,delta=None,animated=True,vertex_colors=None,extra_morphs=None,preserve_normals=False):
        m=resize_head_mesh(m,preserve_normals=preserve_normals)
        if delta is not None:delta=delta*head_scale
        num=len(m.vertices); ids=np.tile([idcs['Head'],0,0,0],(num,1));ww=np.tile([1,0,0,0],(num,1))
        morph_name=facial_morph_names[morph_index] if animated and morph_index is not None else None
        morphs={morph_name:delta} if morph_name is not None else {}
        for morph,change in (extra_morphs or {}).items():morphs[morph]=change*head_scale
        mi=g.mesh_weighted(name,m,material,ids,ww,morphs=morphs,vertex_colors=vertex_colors)
        node=g.node(name+'_Skinned',parent=root,mesh=mi,skin=skin_i)
        for idx,morph in enumerate(morphs):facial_nodes[morph].append((node,idx,len(morphs)))
        return node
    hm=refined_face_mesh();hv=np.asarray(hm.vertices)
    d=np.zeros_like(hv);d[:,1]=.008*np.exp(-((abs(hv[:,0])-.10)/.045)**2-((hv[:,1]-1.755)/.04)**2)*smoothstep((hv[:,2]-.10)/.05)
    face_colors=np.ones((len(hv),4),dtype=np.float32)
    blush=np.zeros(len(hv),dtype=np.float32)
    for sign in (-1,1):
        blush+=np.exp(-((hv[:,0]-sign*.137)/.064)**2-((hv[:,1]-1.770)/.046)**2)*smoothstep((hv[:,2]-.09)/.06)
    face_colors[:,1]=1-.020*np.clip(blush,0,1)
    face_colors[:,2]=1-.016*np.clip(blush,0,1)
    face_node=feature('HeadFaceSculpted',hm,mat_skin,1,d,vertex_colors=face_colors,extra_morphs={'MouthOpenTechnical':jaw_delta(hv)},preserve_normals=True)
    head_attach=centered_from_world('HeadAttachedDetails',g,head)
    def hd(name,mesh,material):return g.add_geom(name,resize_head_mesh(mesh),material,head_attach)
    for sign,side in [(-1,'Left'),(1,'Right')]:
        hd('Ear_'+side,create_ear(sign),mat_skin)
    materials={'skin':mat_skin,'white':mat_white,'iris':mat_iris,'pupil':mat_pupil,'rim':mat_rim,
               'hair':mat_hair_mid,'nostril':mat_nostril,'mouth':mat_mouth,'lip':mat_lip}
    for name,mesh,key,morph,delta in face_features():
        feature(name,mesh,materials[key],morph,delta)
    # One closed, skull-fitted shell: swept volume and grooves are integral.
    for name,mesh,_role in build_hair(head_surface):
        hd(name,mesh,mat_hair)
    # Animations: all hold rest at t0 and tEnd, with seamless transitions.
    def quata(x=0,y=0,z=0):return base.qxyz((x,y,z))
    def keys(poses):
        times=np.asarray([t for t,_ in poses]);angles=np.asarray([a for _,a in poses])
        sample=np.unique(np.r_[times,np.linspace(times[0],times[-1],max(16,int(times[-1]*15)+1))])
        curve=PchipInterpolator(times,angles,axis=0)
        return [(float(t),quata(*a)) for t,a in zip(sample,curve(sample))]
    def ease(t):return float(smoothstep((t-.10)/.28)*(1-smoothstep((t-.77)/.18)))
    clipdefs=[('IDLE_BREATH',4.0),('DEMO_OPEN_HAND',2.5),('DEMO_FIST',2.5),('DEMO_POINT',2.5),('DEMO_PINCH',2.5),('DEMO_TWO_HANDS',2.5),('DEMO_WRIST_ROTATION',2.5),('DEMO_FINGER_SPREAD',2.5),('DEMO_FULL_BODY_TEST',3.2),('DEMO_SHOULDER_STRESS',3.5),('DEMO_HEAD_TURN',2.8),('DEMO_ELBOW_STRESS',3.0),('DEMO_WRIST_FLEX',2.8)]
    def track(name,duration):
        times=[0.,round(duration*.20,4),round(duration*.44,4),round(duration*.7,4),round(duration*.86,4),duration]
        tracks={}
        for side in ['Left','Right']:
            s=-1 if side=='Left' else 1
            for finger,arr in fingers[side].items():
                for k,node in enumerate(arr):
                    bend=[.82,.97,.73][k] if finger!='Thumb' else [.48,.64,.44][k]
                    spread={'Little':-.25,'Ring':-.09,'Middle':.07,'Index':.23,'Thumb':-.08}.get(finger,0.)
                    pose=[]
                    for t in times:
                        a=ease(t/duration)
                        if name=='DEMO_OPEN_HAND':curl=.80*(1-a)
                        elif name in ('DEMO_FIST','DEMO_FULL_BODY_TEST','DEMO_SHOULDER_STRESS'):curl=a
                        elif name=='DEMO_POINT':curl=.03 if (side=='Right' and finger=='Index') else a*.85
                        elif name=='DEMO_PINCH':curl=a*(.6 if finger in ('Index','Thumb') else .18)
                        elif name=='DEMO_FINGER_SPREAD':curl=.07
                        elif name=='IDLE_BREATH':curl=.045
                        else:curl=.14
                        pitch=curl*bend
                        zrot=(spread*a if k==0 and name=='DEMO_FINGER_SPREAD' else 0.)*(1 if s==1 else -1)
                        pose.append((t,(pitch,0.,zrot)))
                    tracks[node]=keys(pose)
            for part in ('Clavicle','UpperArm','LowerArm','Hand'):
                node=nodes[side+part]
                poses=[]
                for t in times:
                    a=ease(t/duration)
                    if name=='DEMO_SHOULDER_STRESS':
                        axis={'Clavicle':(0,0,s*.23),'UpperArm':(-.14,0,s*.42),'LowerArm':(.20,0,-s*.15),'Hand':(0,s*.18,0)}[part]
                    elif name in ('DEMO_FULL_BODY_TEST','DEMO_TWO_HANDS'):
                        axis={'Clavicle':(0,0,s*.10),'UpperArm':(.16,0,s*.21),'LowerArm':(-.21,0,0),'Hand':(0,s*.18,0)}[part]
                    elif name=='DEMO_WRIST_ROTATION':axis=(.15,.44*s,0) if part=='Hand' else (0,0,0)
                    elif name=='DEMO_WRIST_FLEX':axis=(.42,0,s*.16) if part=='Hand' else (0,0,0)
                    elif name=='DEMO_ELBOW_STRESS':axis=(-.85,0,0) if part=='LowerArm' else ((-.10,0,s*.14) if part=='UpperArm' else (0,0,0))
                    elif name=='IDLE_BREATH':axis=(.02,0,.008*s) if part in ('Clavicle','UpperArm') else (0,0,0)
                    else:axis=(0,0,0)
                    poses.append((t,tuple(a*np.asarray(axis))))
                tracks[node]=keys(poses)
        for part in ('Spine','Chest','Neck','Head'):
            ps=[]
            for t in times:
                a=ease(t/duration)
                if name in ('DEMO_FULL_BODY_TEST','DEMO_SHOULDER_STRESS'):
                    rot={'Spine':(.05,0,.05),'Chest':(.04,.10,0),'Neck':(0,0,0),'Head':(0,-.07,0)}[part]
                elif name=='DEMO_HEAD_TURN':
                    rot={'Spine':(0,0,0),'Chest':(0,0,0),'Neck':(0,.10,0),'Head':(0,.31,-.04)}[part]
                elif name=='IDLE_BREATH':rot={'Spine':(.007,0,0),'Chest':(-.018,0,0),'Neck':(0,0,0),'Head':(0,0,0)}[part]
                else:rot=(0,0,0)
                ps.append((t,tuple(np.asarray(rot)*a)))
            tracks[nodes[part]]=keys(ps)
        g.add_animation(name,tracks)
    for nam,dur in clipdefs:track(nam,dur)
    # Provisional static handshape studies derived visually from the chart.
    # These remain separate from the greeting catalog and are not validated LSB.
    for letter,shape in LETTER_HANDSHAPE_STUDIES.items():
        tracks={}
        for finger,arr in fingers['Left'].items():
            for k,node in enumerate(arr):
                curl=shape['thumb'] if finger=='Thumb' else shape['curls'][finger]
                angle=curl*([.82,.97,.73][k] if finger!='Thumb' else [.48,.64,.44][k])
                spread=(shape['thumbSpread'] if finger=='Thumb' and k==0
                        else shape['spread'].get(finger,0.) if k==0 else 0.)
                tracks[node]=keys([(0,(0,0,0)),(.45,(angle,0,spread)),(1.8,(angle,0,spread)),(2.2,(0,0,0))])
        tracks[nodes['LeftHand']]=keys([
            (0,(0,0,0)),(.45,shape['wrist']),(1.8,shape['wrist']),(2.2,(0,0,0))])
        # A one-hand dactylology study should not leave the other raised palm
        # competing with the target pose. Turn only its palm inward so the
        # jacket sleeve stays in its natural, undeformed bind pose.
        # Pronation follows the actual elbow-to-wrist axis, distributed over
        # forearm and hand instead of a large isolated global-Y wrist twist.
        axis=world_wrist['Right']-g.world(nodes['RightLowerArm'])[:3,3]
        axis/=np.linalg.norm(axis)
        for part,fraction in [('RightLowerArm',.70),('RightHand',.30)]:
            angles=tuple(Rotation.from_rotvec(axis*(-1.05*fraction)).as_euler('xyz'))
            tracks[nodes[part]]=keys([(0,(0,0,0)),(.45,angles),(1.8,angles),(2.2,(0,0,0))])
        for finger,arr in fingers['Right'].items():
            for k,node in enumerate(arr):
                curl=.28 if finger=='Thumb' else .34
                angle=curl*([.82,.97,.73][k] if finger!='Thumb' else [.48,.64,.44][k])
                tracks[node]=keys([(0,(0,0,0)),(.45,(angle,0,0)),(1.8,(angle,0,0)),(2.2,(0,0,0))])
        g.add_animation('QA_DACTILO_'+letter,tracks)
        g.doc['animations'][-1]['extras']={'status':'provisional-handshape-study','handshape':'static','linguisticValidation':'none','source':'Villca alphabet chart; visual interpretation only'}
    for name,index in [('DEMO_BROW_LIFT',0),('DEMO_CHEEK_SMILE',1),('DEMO_EYE_BLINK',2),('DEMO_MOUTH_OPEN',3)]:
        moments=np.array([0.,.45,.8,1.35,1.8],np.float32)
        weights=np.array([0.,.55,1.,.55,0.],np.float32)
        morph_name=facial_morph_names[index]
        anim={'name':name,'samplers':[],'channels':[]}
        time_accessor=g.acc(moments,'SCALAR',extrema=True)
        for node,target_index,target_count in facial_nodes[morph_name]:
            values=np.zeros((len(weights),target_count),np.float32);values[:,target_index]=weights
            sampler=len(anim['samplers'])
            anim['samplers'].append({'input':time_accessor,'output':g.acc(values.ravel(),'SCALAR'),'interpolation':'LINEAR'})
            anim['channels'].append({'sampler':sampler,'target':{'node':node,'path':'weights'}})
        g.doc['animations'].append(anim)
    from retarget_hola import add_hola
    add_hola(g,nodes,Path(__file__).resolve().parents[4]/'public/avatars/signalink_avatar.glb')
    # glTF material factors are linear; atlas pixels remain in their sRGB texture.
    for material in g.doc['materials']:
        pbr=material['pbrMetallicRoughness']
        if 'baseColorTexture' not in pbr:
            rgb=pbr['baseColorFactor'][:3]
            pbr['baseColorFactor'][:3]=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
    g.doc['asset']['copyright']='Procedural SignaLink V5.32 demonstration; LSB motions not linguistically validated.'
    g.doc['extras']={'project':'SignaLink','version':'v5.32-facial-harmony-refinement','scope':'technology and UX QA; not LSB interpretation',
      'status':'needs-real-device-and-linguistic-validation', 'isValidatedLSB':False,'coordinateSystem':'Y up, +Z forward',
      'improvements':['single humanoid hierarchy','continuous jacket and tapered sleeves with bent elbows','watertight palms and anatomically ordered fingers with splay','restored original cranial and mandibular silhouette without a global lower-face remap','integrated maxillary support and regionally shaped nasal radix, dorsum, rounded tip, alae and downward-facing nostril slits','balanced orbital, temporal, zygomatic and malar planes with softer cheek transitions','closed sculpted pinnae with integrated helix, antihelix, concha, tragus, antitragus and lobule','asymmetric swept quiff with integrated waves and combed grooves','shared full-body skin','reframed blazer texture with extended skinned lapels and hem','24 static one-hand letter studies with support palm turned inward'],
      'limits':['facial morphs are only preliminary, not full LSB nonmanual markers','chart-derived handshapes are visual approximations','dynamic letters and number signs still need references','procedural mascot sculpt, not a high-fidelity reproduction of the reference','clips are technical demonstrations']}
    # Skinned mesh transforms are ignored by glTF; put them at scene root.
    for i,n in enumerate(g.doc['nodes']):
        if 'skin' in n:
            g.doc['nodes'][root]['children'].remove(i)
            g.doc['scenes'][0]['nodes'].append(i)
            g.parents[i]=None
    path=g.save(out)
    meta={'file':path.name,'version':'v5.32','bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
          'nodes':len(g.doc['nodes']),'skins':len(g.doc['skins']),'jointCount':len(rig),'skinnedMeshNames':[n['name'] for n in g.doc['nodes'] if 'skin' in n],
          'clips':[a['name'] for a in g.doc['animations']], 'notValidatedLSB':True,'source':'build_signalink_avatar_v5.py'}
    path.with_suffix('.manifest.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
    print(json.dumps(meta,ensure_ascii=False,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',default='signalink_avatar_v5_refined.glb');p.add_argument('--resolution',type=float,default=.012)
    args=p.parse_args();build(args.output,args.resolution)
