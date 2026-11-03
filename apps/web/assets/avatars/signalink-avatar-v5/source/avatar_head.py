"""Anatomical stylized head; one shared surface for skull, nose and facial attachments.
World coordinates: metres, Y up, +Z front. No linguistic animation content.
"""
import numpy as np
import trimesh
from scipy.interpolate import PchipInterpolator
import build_signalink_avatar_v3 as base

Y=np.array([1.555,1.565,1.580,1.595,1.610,1.625,1.640,1.660,1.680,1.720,1.770,1.820,1.870,1.920,1.980,2.040,2.105])
# Narrower mandibular and temporal sections, with a fuller parietal vault. The
# old profile was close to a ball: cheek, temple and crown widths barely changed.
WIDTH=PchipInterpolator(Y,[0,.045,.065,.096,.119,.137,.151,.165,.170,.177,.188,.190,.181,.171,.155,.112,0])
FRONT=PchipInterpolator(Y,[0,.058,.088,.110,.129,.140,.148,.153,.157,.161,.162,.160,.154,.150,.138,.102,0])
BACK=PchipInterpolator(Y,[0,.030,.049,.067,.085,.101,.113,.125,.135,.154,.170,.180,.181,.175,.154,.108,0])
NOSE_Y=[1.720,1.740,1.760,1.782,1.805,1.835,1.865,1.895,1.925,1.945]
NOSE_HEIGHT=PchipInterpolator(NOSE_Y,[0,.002,.008,.021,.029,.026,.015,.005,.001,0])
NOSE_WIDTH=PchipInterpolator(NOSE_Y,[.012,.018,.027,.032,.034,.030,.022,.017,.014,.012])

def cranial_sections(y):
    """Rounded pole closures and separate mandibular/parietal cross sections."""
    y=np.asarray(y);width=WIDTH(y);front=FRONT(y);back=BACK(y)
    # A square-root cap has a horizontal tangent at the crown/chin. PCHIP
    # interpolation all the way to a zero-width pole creates a pointed skull.
    for low,high,at_upper in ((Y[0],1.580,False),(2.040,Y[-1],True)):
        t=np.clip((y-low)/(high-low),0,1)
        factor=np.sqrt(np.maximum(0,1-(t if at_upper else 1-t)**2))
        anchor=low if at_upper else high
        use=(y>=low)&(y<=high)
        blend=smooth((t-.15)/.55 if at_upper else (.85-t)/.55)
        width=np.where(use,(1-blend)*width+blend*float(WIDTH(anchor))*factor,width)
        front=np.where(use,(1-blend)*front+blend*float(FRONT(anchor))*factor,front)
        back=np.where(use,(1-blend)*back+blend*float(BACK(anchor))*factor,back)
    return width,front,back

def smooth(t):
    t=np.clip(t,0,1);return t*t*(3-2*t)

def relief(x,y):
    x,y=np.broadcast_arrays(np.asarray(x),np.asarray(y));ax=np.abs(x)
    ny=np.clip(y,NOSE_Y[0],NOSE_Y[-1])
    nose=NOSE_HEIGHT(ny)*np.exp(-.8*(x/NOSE_WIDTH(ny))**2)
    # The anatomy is part of the head skin: broad planes overlap and fade into
    # each other instead of reading as separate beads or sharp carved lines.
    # A low radix saddle, narrower bony dorsum, and separate soft tip/alae give
    # the nose a bridge-to-tip transition. A single broad bump looked like a
    # bead from the front and a cone in profile.
    radix_saddle=-.0015*np.exp(-(x/.023)**2-((y-1.887)/.016)**2)
    bridge=.0042*np.exp(-(x/.020)**2-((y-1.850)/.060)**4)
    # A broader, lower cartilage bulb gives the nose a soft turn in profile.
    # The dense contour rows below preserve this curve instead of faceting it.
    tip=.0080*np.exp(-(x/.040)**2-((y-1.790)/.032)**2)
    alae=.0065*np.exp(-((ax-.033)/.016)**2-((y-1.770)/.015)**2)
    alar_crease=-.0010*np.exp(-((ax-.048)/.009)**2-((y-1.773)/.013)**2)
    columella=.0020*np.exp(-(x/.010)**2-((y-1.753)/.012)**2)
    sidewalls=-.0008*np.exp(-((ax-.049)/.016)**2-((y-1.798)/.029)**2)

    # Maxillary support is a broad plane under the nose and beside the philtrum,
    # not a pair of cheek beads. It gives the nasal base and upper lip a common
    # facial foundation while fading before the orbital rim and mouth.
    maxillary_projection=.0063*np.exp(-(x/.118)**4)*smooth((y-1.675)/.040)*(1-smooth((y-1.815)/.040))

    # Orbicularis oculi recess and the soft bony orbital rim around each eye.
    # EYE_X/EYE_Y are shared with the eyelid, iris and brow geometry.
    orbital_recess=0.;orbital_rim=0.;brow_ridges=0.
    for sign in (-1,1):
        dx=x-sign*EYE_X;dy=y-EYE_Y
        orbit=np.sqrt((dx/.060)**2+(dy/.044)**2)
        orbital_recess+=.0024*np.exp(-((orbit-.72)/.46)**2)
        # Keep the bony roll above the eye; a full elliptical ridge creates an
        # unnatural horizontal band where both lower orbital loops meet.
        orbital_rim+=.0017*np.exp(-(dx/.052)**2-((dy-.027)/.016)**2)
        brow_center=EYE_Y+.043+.004*np.exp(-(dx/.035)**2)
        brow_ridges+=.0068*np.exp(-(dx/.058)**2-((y-brow_center)/.018)**2)
    orbital_recess=-orbital_recess
    glabella=.0045*np.exp(-(x/.026)**2-((y-1.887)/.032)**2)

    # Zygomatic arch, cheek pad and the shallow submalar transition. The arch
    # rises toward the temple, then blends into the masseter and jaw angle.
    cheek_axis=1.816-.018*np.clip((ax-.105)/.070,0,1)
    zygomatic=.0095*np.exp(-((ax-.140)/.050)**2-((y-cheek_axis)/.034)**2)
    cheek_pad=.0042*np.exp(-((ax-.105)/.056)**2-((y-1.786)/.050)**2)
    submalar_hollow=.0015*np.exp(-((ax-.137)/.040)**2-((y-1.766)/.036)**2)
    temporal_hollow=.0028*np.exp(-((ax-.158)/.040)**2-((y-1.900)/.054)**2)

    # The upper lip's supporting fat pad and a very low nasolabial crease.
    # The crease tapers at both ends so it never becomes a drawn-on stripe.
    nasolabial_pad=.0018*np.exp(-((ax-.073)/.037)**2-((y-1.747)/.040)**2)
    fold_t=np.clip((ax-.025)/.055,0,1)
    fold_y=1.775-.062*fold_t+.004*np.sin(np.pi*fold_t)
    fold_fade=smooth((ax-.021)/.008)*(1-smooth((ax-.071)/.010))
    nasolabial_fold=.00055*np.exp(-((y-fold_y)/.0095)**2)*fold_fade
    philtrum_columns=sum(.0009*np.exp(-((x-s*.010)/.008)**2-((y-1.739)/.026)**2) for s in (-1,1))
    philtrum_groove=.0006*np.exp(-(x/.008)**2-((y-1.738)/.026)**2)

    # A less spherical lower face: masseter support at the jaw angle, a soft
    # mandibular edge and a broad menton pad with a restrained mental crease.
    masseter=.0055*np.exp(-((ax-.145)/.030)**2-((y-1.690)/.044)**2)
    jaw_angle=.0090*np.exp(-((ax-.145)/.030)**2-((y-1.658)/.032)**2)
    chin=.0090*np.exp(-(x/.060)**2-((y-1.608)/.033)**2)
    mental_crease=.0007*np.exp(-(x/.046)**2-((y-1.642)/.009)**2)

    return (nose+radix_saddle+bridge+tip+alae+alar_crease+columella+sidewalls
            +maxillary_projection+orbital_rim+brow_ridges+glabella
            +zygomatic+cheek_pad+nasolabial_pad+philtrum_columns+masseter
            +jaw_angle+chin-orbital_recess-submalar_hollow
            -temporal_hollow-nasolabial_fold-philtrum_groove-mental_crease)

def front_surface(x,y):
    x,y=np.broadcast_arrays(np.asarray(x),np.asarray(y));yy=np.clip(y,Y[0],Y[-1])
    width,depth,_=cranial_sections(yy)
    width=np.maximum(width,1e-7);ratio=np.clip(np.abs(x/width),0,1)
    cos=np.sqrt(np.maximum(0,1-ratio**2))
    plane=np.maximum(0,1-ratio**2.65)**(1/2.65)
    return .008+depth*plane+relief(x,yy)*smooth((cos-.05)/.75)

def head_surface(phi,y):
    phi,y=np.broadcast_arrays(phi,y);yy=np.clip(y,Y[0],Y[-1]);c=np.cos(phi)
    width,front,back=cranial_sections(yy)
    x=width*np.sin(phi)
    plane=np.maximum(0,1-np.abs(np.sin(phi))**2.65)**(1/2.65)
    z=.008+np.where(c>=0,front*plane,back*c)+relief(x,yy)*smooth((c-.05)/.75)
    return np.stack((x,yy,z),axis=-1)

def create_head(rings=104,segments=192):
    # Retain horizontal contour loops exactly at the cranial profile landmarks,
    # with extra resolution around the jaw, orbital band, nose and chin.
    critical_rows=np.array([1.575,1.595,1.610,1.625,1.635,1.640,1.650,1.658,1.660,
                            1.680,1.690,1.704,1.709,1.720,1.739,1.747,1.766,1.782,
                            1.772,1.778,1.784,1.790,1.796,1.802,1.808,1.814,1.820,1.826,
                            1.834,1.846,1.862,1.887,1.900,1.919,1.950,1.980])
    rows=np.unique(np.r_[np.linspace(Y[0],Y[-1],rings+2)[1:-1],Y[1:-1],critical_rows])
    row_count=len(rows)
    phis=np.arange(segments)*2*np.pi/segments
    vertices=head_surface(phis[None,:],rows[:,None]).reshape(-1,3).tolist()
    vertices.extend([[0,Y[0],.008],[0,Y[-1],.008]])
    bottom=len(vertices)-2;top=bottom+1;faces=[]
    # Reserve small surface patches and replace their latitude/longitude grid
    # with quad annuli that follow the eye and mouth contours. The glTF export
    # triangulates each quad, but the edge loops remain explicit in its indices.
    front_cols=list(range(segments*3//4,segments))+list(range(0,segments//4+1))
    front_phi=np.asarray([phis[j] for j in front_cols])
    patch_specs=[
        {'kind':'eye','cx':-EYE_X,'cy':EYE_Y,'hx':.047,'hy':.039},
        {'kind':'eye','cx': EYE_X,'cy':EYE_Y,'hx':.047,'hy':.039},
        {'kind':'nose','cx':0.,'cy':1.815,'hx':.028,'hy':.067},
        {'kind':'mouth','cx':0.,'cy':1.709,'hx':.084,'hy':.034},
        {'kind':'temple','cx':-.153,'cy':1.900,'hx':.020,'hy':.027},
        {'kind':'temple','cx': .153,'cy':1.900,'hx':.020,'hy':.027},
        {'kind':'cheek','cx':-.150,'cy':1.810,'hx':.023,'hy':.024},
        {'kind':'cheek','cx': .150,'cy':1.810,'hx':.023,'hy':.024},
        {'kind':'jaw','cx':-.142,'cy':1.660,'hx':.024,'hy':.026},
        {'kind':'jaw','cx': .142,'cy':1.660,'hx':.024,'hy':.026},
        {'kind':'chin','cx':0.,'cy':1.606,'hx':.040,'hy':.018},
    ]
    # Each patch is snapped to existing rows and meridians, so its outer loop
    # reuses the surrounding head vertices and the complete skin stays closed.
    patches=[];masked=set()
    for spec in patch_specs:
        r0=int(np.argmin(np.abs(rows-(spec['cy']-spec['hy']))))
        r1=int(np.argmin(np.abs(rows-(spec['cy']+spec['hy']))))
        if r1<=r0:raise ValueError('Facial loop patch needs at least one row')
        row_y=spec['cy']
        xrow=WIDTH(row_y)*np.sin(front_phi)
        c0=int(np.argmin(np.abs(xrow-(spec['cx']-spec['hx']))))
        c1=int(np.argmin(np.abs(xrow-(spec['cx']+spec['hx']))))
        if c1<=c0:raise ValueError('Facial loop patch needs at least one meridian')
        cells={(r,c) for r in range(r0,r1) for c in range(c0,c1)}
        if masked.intersection(cells):raise ValueError('Facial loop patches overlap')
        masked.update(cells);patches.append((spec,r0,r1,c0,c1))

    def grid_index(r,c):return r*segments+front_cols[c]

    def boundary_loop(r0,r1,c0,c1):
        return ([grid_index(r0,c) for c in range(c0,c1+1)]
                +[grid_index(r,c1) for r in range(r0+1,r1+1)]
                +[grid_index(r1,c) for c in range(c1-1,c0-1,-1)]
                +[grid_index(r,c0) for r in range(r1-1,r0,-1)])

    def stitch_rings(outer,contours,center):
        # All loops share the boundary's radial rays. Clamp each new radius
        # inside the previous loop; independent ellipse parameterizations can
        # cross a curved boundary even when the surface remains watertight.
        center=np.asarray(center,dtype=float)
        boundary_xy=np.asarray(vertices)[outer,:2]
        directions=boundary_xy-center
        previous_radius=np.linalg.norm(directions,axis=1)
        directions/=previous_radius[:,None]
        ray_angles=np.arctan2(directions[:,1],directions[:,0])
        previous=outer
        for contour in contours:
            ring=[]
            sample=np.asarray([contour(t) for t in np.linspace(-np.pi,np.pi,1024,endpoint=False)])-center
            angles=np.arctan2(sample[:,1],sample[:,0]);radii=np.linalg.norm(sample,axis=1)
            order=np.argsort(angles)
            radius=np.minimum(np.interp(ray_angles,angles[order],radii[order],period=2*np.pi),previous_radius*.92)
            for x,y in center+directions*radius[:,None]:
                ring.append(len(vertices));vertices.append([x,y,float(front_surface(x,y))])
            for k in range(len(previous)):
                n=(k+1)%len(previous)
                faces.extend(([previous[k],previous[n],ring[n]],
                              [previous[k],ring[n],ring[k]]))
            previous=ring
            previous_radius=radius
        center_i=len(vertices);vertices.append([center[0],center[1],float(front_surface(*center))])
        for k in range(len(previous)):
            faces.append([previous[k],previous[(k+1)%len(previous)],center_i])

    loop_report=[]
    for spec,r0,r1,c0,c1 in patches:
        boundary=boundary_loop(r0,r1,c0,c1)
        if spec['kind']=='eye':
            cx,cy=spec['cx'],spec['cy']
            contours=[]
            for rx,up,down in ((.050,.031,.025),(.047,.028,.022),(.044,.024,.019),
                               (.041,.019,.014),(.032,.014,.010),(.021,.009,.006)):
                def contour(t,rx=rx,up=up,down=down,cx=cx,cy=cy):
                    cs=np.cos(t);sn=np.sin(t)
                    return cx+rx*cs,cy+(up if sn>=0 else down)*sn*(1-.17*abs(cs))
                contours.append(contour)
            center=(cx,cy)
        elif spec['kind']=='nose':
            cx,cy=spec['cx'],spec['cy'];contours=[]
            for rx,up,down in ((.027,.063,.064),(.023,.053,.055),(.019,.043,.045),
                               (.014,.032,.034),(.009,.021,.022),(.004,.010,.011)):
                def contour(t,rx=rx,up=up,down=down,cx=cx,cy=cy):
                    cs=np.cos(t);sn=np.sin(t)
                    return cx+rx*cs,cy+(up if sn>=0 else down)*sn
                contours.append(contour)
            center=(cx,cy)
        elif spec['kind']=='mouth':
            cx,cy=spec['cx'],spec['cy'];contours=[]
            for rx,ry in ((.075,.029),(.070,.024),(.064,.019),(.058,.014),
                          (.042,.009),(.022,.0045),(.008,.002)):
                def contour(t,rx=rx,ry=ry,cx=cx,cy=cy):
                    cs=np.cos(t);sn=np.sin(t)
                    centerline=cy-.0055+.0185*(rx/.075)**2*cs*cs
                    return cx+rx*cs,centerline+ry*sn
                contours.append(contour)
            center=(cx,cy-.0055)
        else:
            cx,cy=spec['cx'],spec['cy'];contours=[]
            for scale in (1.,.82,.64,.46,.30,.15):
                rx=spec['hx']*scale;ry=spec['hy']*scale
                def contour(t,rx=rx,ry=ry,cx=cx,cy=cy):
                    return cx+rx*np.cos(t),cy+ry*np.sin(t)
                contours.append(contour)
            center=(cx,cy)
        stitch_rings(boundary,contours,center)
        loop_report.append({"region":spec["kind"],"boundary_vertices":len(boundary),"concentric_contour_loops":len(contours)})
    patch_triangles=np.asarray(vertices)[np.asarray(faces)]
    patch_cross=np.cross(patch_triangles[:,1]-patch_triangles[:,0],patch_triangles[:,2]-patch_triangles[:,0])
    inverted_patch_triangles=int(np.count_nonzero(patch_cross[:,2]<=0))
    if inverted_patch_triangles:
        raise ValueError(f'Facial patch folds: {inverted_patch_triangles} inverted projected triangles')
    for j in range(segments):
        k=(j+1)%segments;faces.append([bottom,k,j]);faces.append([top,(row_count-1)*segments+j,(row_count-1)*segments+k])
    for r in range(row_count-1):
        for j in range(segments):
            col=front_cols.index(j) if j in front_cols[:-1] else None
            if col is not None and (r,col) in masked:continue
            a=r*segments+j;b=r*segments+(j+1)%segments;c=a+segments;d=b+segments
            faces.extend([[a,b,c],[b,d,c]])
    m=trimesh.Trimesh(vertices=vertices,faces=faces,process=True)
    if m.volume<0:m.invert()
    # The regular grid and feature annuli share one analytic surface. Estimate
    # its front-facing normals from that surface so the topology transitions
    # do not show as dark crease lines in the rendered nose and eye sockets.
    front=np.asarray(m.vertices);mask=front[:,2]>.035
    eps=1e-4;x=front[mask,0];y=front[mask,1]
    dzdx=(front_surface(x+eps,y)-front_surface(x-eps,y))/(2*eps)
    dzdy=(front_surface(x,y+eps)-front_surface(x,y-eps))/(2*eps)
    analytic=np.column_stack((-dzdx,-dzdy,np.ones_like(dzdx)))
    analytic/=np.maximum(np.linalg.norm(analytic,axis=1,keepdims=True),1e-12)
    normals=np.asarray(m.vertex_normals).copy();normals[mask]=analytic
    # Keep custom front normals on the same side as the actual triangle
    # winding at the transition to the temples and silhouette.
    opposing=np.einsum('ij,ij->i',normals[mask],m.vertex_normals[mask])<0
    normals[np.flatnonzero(mask)[opposing]]*=-1
    m.vertex_normals=normals
    m.metadata["topology"]={
        "closed_anatomical_surface":True,
        "cranial_contour_rows":row_count,
        "landmark_rows":len(Y)-2,
        "jaw_contour_rows_y_m":[1.595,1.610,1.625,1.635,1.640,1.650,1.658,1.660,1.680,1.690,1.704],
        "anatomical_regions":["cranial_vault","temporal_hollows","orbicular_orbits","supraorbital_ridges","glabella","nasal_radix","nasal_dorsum","nasal_tip","alar_wings","columella","maxillary_support","zygomatic_arches","malar_pads","submalar_hollows","nasolabial_fat_pads","tapered_nasolabial_folds","philtrum","masseter_planes","mandibular_angles","menton_pad","mental_crease"],
        "facial_relief":"continuous analytic displacement on the closed head surface",
        "facial_patches":loop_report,
        "eye_loops_each":next(p["concentric_contour_loops"] for p in loop_report if p["region"]=="eye"),
        "nasal_bridge_loops":next(p["concentric_contour_loops"] for p in loop_report if p["region"]=="nose"),
        "mouth_loops":next(p["concentric_contour_loops"] for p in loop_report if p["region"]=="mouth"),
        "facial_patch_inverted_triangles":inverted_patch_triangles,
        "patch_mapping":"nested radial rays with strictly decreasing radii",
    }
    return m


def create_ear(sign, rings=18, segments=96):
    """Closed stylized pinna with integrated helix, antihelix and concha relief."""
    sign=float(sign);cx=sign*.197;cy=1.810;cz=.004
    rx=.034;ry=.056;depth=.024
    theta=np.arange(segments)*2*np.pi/segments
    ct=np.cos(theta);st=np.sin(theta)
    vertices=[];faces=[]
    paths=[
        # Main antihelix and its superior fork, laid into the cartilage surface.
        ([(-.02,-.52),(.10,-.28),(.12,-.02),(.07,.24),(-.05,.46),(-.30,.63)],.0032,.070),
        ([(.07,.24),(.29,.43),(.42,.54)],.0025,.065),
    ]
    for shell in range(2):
        front=shell==0
        offset=len(vertices)
        vertices.append((cx,cy,cz+(depth if front else -depth)))
        for r in np.linspace(1/rings,1,rings):
            u=r*ct;v=r*st
            x=cx+sign*rx*u;y=cy+ry*v
            if front:
                z=np.full_like(u,cz+depth*np.sqrt(np.maximum(1-r*r,0)))
                z+=.0045*np.exp(-((r-.80)/.085)**2) # rolled helix
                for points,height,width in paths:
                    distance=np.full_like(u,np.inf)
                    for a,b in zip(points[:-1],points[1:]):
                        a=np.asarray(a);d=np.asarray(b)-a
                        t=np.clip(((u-a[0])*d[0]+(v-a[1])*d[1])/max(float(d@d),1e-9),0,1)
                        distance=np.minimum(distance,np.hypot(u-a[0]-t*d[0],v-a[1]-t*d[1]))
                    z+=height*np.exp(-(distance/width)**2)
                z-=.0055*np.exp(-((u-.02)/.24)**2-((v-.02)/.33)**2) # concha
                z+=.0032*np.exp(-((u+.53)/.11)**2-((v+.02)/.15)**2) # tragus
                z+=.0027*np.exp(-((u-.30)/.13)**2-((v+.53)/.12)**2) # antitragus
                z+=.0020*np.exp(-(u/.43)**2-((v+.82)/.14)**2) # lobule
            else:
                z=np.full_like(u,cz-depth*np.sqrt(np.maximum(1-r*r,0)))
            vertices.extend(np.column_stack((x,y,z)))
        first=offset+1
        for j in range(segments):faces.append([offset,first+j,first+(j+1)%segments])
        for row in range(rings-1):
            a=first+row*segments;b=a+segments
            for j in range(segments):
                nxt=(j+1)%segments
                faces.extend(([a+j,b+j,a+nxt],[a+nxt,b+j,b+nxt]))
    shell_size=1+rings*segments
    outer_a=1+(rings-1)*segments;outer_b=shell_size+outer_a
    for j in range(segments):
        nxt=(j+1)%segments
        faces.extend(([outer_a+j,outer_b+j,outer_a+nxt],
                      [outer_a+nxt,outer_b+j,outer_b+nxt]))
    mesh=trimesh.Trimesh(vertices=np.asarray(vertices),faces=np.asarray(faces),process=True)
    trimesh.repair.fix_normals(mesh)
    if mesh.volume<0:mesh.invert()
    mesh.metadata['anatomy']=['helix','antihelix','concha','tragus','antitragus','lobule']
    return mesh

EYE_Y=1.846
EYE_X=.078
EYE_A=.039
UPPER=.0175
LOWER=.0125

def eye_surface(x,y,cx):
    u=(np.asarray(x)-cx)/EYE_A;v=(np.asarray(y)-EYE_Y)/.029
    dome=.0035*np.maximum(0,1-u*u-v*v)
    return front_surface(x,y)+.002+dome

def lens(cx,rx,ry,zoffset=0,rings=10,segments=64,eye=False):
    vertices=[(cx,EYE_Y,float(eye_surface(cx,EYE_Y,cx)+zoffset))];faces=[]
    for r in np.linspace(1/rings,1,rings):
        for t in np.arange(segments)*2*np.pi/segments:
            x=cx+r*rx*np.cos(t)
            if eye:
                y=EYE_Y+r*(UPPER if np.sin(t)>=0 else LOWER)*np.sin(t)*(1-.17*abs(np.cos(t)))
            else:y=EYE_Y+r*ry*np.sin(t)
            vertices.append((x,y,float(eye_surface(x,y,cx)+zoffset)))
    for j in range(segments):faces.append([0,1+j,1+(j+1)%segments])
    for r in range(rings-1):
        for j in range(segments):
            a=1+r*segments+j;b=1+r*segments+(j+1)%segments;c=a+segments;d=b+segments
            faces.extend([[a,c,b],[b,c,d]])
    # Back closure lies below the facial surface, not in front of the eyelid.
    n=len(vertices);vertices.append((cx,EYE_Y,float(front_surface(cx,EYE_Y)-.004)))
    edge=1+(rings-1)*segments
    for j in range(segments):faces.append([n,edge+(j+1)%segments,edge+j])
    m=trimesh.Trimesh(vertices=vertices,faces=faces,process=True)
    if m.volume<0:m.invert()
    return m

def jaw_delta(vertices):
    v=np.asarray(vertices);a=.07*smooth((1.715-v[:,1])/.068)*smooth((v[:,2]-.03)/.10)
    y=v[:,1]-1.72;z=v[:,2]+.04;d=np.zeros_like(v)
    d[:,1]=y*(np.cos(a)-1)-z*np.sin(a)
    d[:,2]=y*np.sin(a)+z*(np.cos(a)-1)
    return d

def blink_delta(m,cx):
    old=np.asarray(m.vertices);new=old.copy();new[:,1]=EYE_Y+(old[:,1]-EYE_Y)*.035
    new[:,2]=eye_surface(old[:,0],new[:,1],cx)+.012
    return new-old

def lid(cx,upper=True):
    sign=1 if upper else -1;h=UPPER if upper else LOWER
    vertices=[];faces=[];blink=[]
    for u in np.linspace(-.999,.999,49):
        arc=np.sqrt(1-u*u)*(1-.17*abs(u))
        for t in np.linspace(0,1,5):
            x=cx+(EYE_A+.009*t)*u;y=EYE_Y+sign*(h+.008*t)*arc
            z=float(front_surface(x,y)+.0015+.0025*np.sin(np.pi*t))
            if t==0:z=float(eye_surface(x,y,cx)+.0008)
            vertices.append((x,y,z));dy=-(y-EYE_Y)*.97*(1-t)
            closed_z=float(eye_surface(x,y+dy,cx)+.012*(1-t))
            blink.append((0,dy,closed_z-z))
    for i in range(48):
        for j in range(4):
            a=i*5+j;b=a+5;faces.extend([[a,b,a+1],[a+1,b,b+1]])
    m=trimesh.Trimesh(vertices=vertices,faces=faces,process=False)
    if np.mean(m.face_normals[:,2])<0:m.invert()
    return m,np.asarray(blink)

def face_features():
    """(name, mesh, material key, morph index, delta) in unscaled rest world space."""
    specs=[]
    def add(name,m,mat,morph=None,delta=None):specs.append((name,m,mat,morph,delta))
    for sign,side in [(-1,'Left'),(1,'Right')]:
        cx=sign*EYE_X
        for name,rx,ry,offset,mat,is_eye in [
            ('Sclera',.037,.023,0,'white',True),
            ('LimbalRing',.021,.019,.001,'rim',False),
            ('Iris',.018,.0155,.0018,'iris',False),
            ('Pupil',.0085,.009,.0028,'pupil',False)]:
            m=lens(cx,rx,ry,offset,eye=is_eye);add(side+name,m,mat)
        x=cx-.006;y=EYE_Y+.007;z=float(eye_surface(x,y,cx)+.0045)
        m=base.ellipsoid((x,y,z),(.0043,.0043,.0013),2);add(side+'Catchlight',m,'white')
        for upper in (True,False):
            m,d=lid(cx,upper);add(side+('UpperEyeLid' if upper else 'LowerEyeLid'),m,'skin',2,d)
        points=[];radii=[]
        for u in np.linspace(-.99,.99,37):
            x=cx+EYE_A*u;y=EYE_Y+UPPER*np.sqrt(1-u*u)*(1-.17*abs(u))
            points.append((x,y,float(eye_surface(x,y,cx)+.0011)));radii.append(.00035+.0010*(1-u*u))
        m=base.uv_loft(points,radii,10,2);add(side+'LashLine',m,'rim',2,blink_delta(m,cx))
        pts=[];r=[]
        for u in np.linspace(-1,1,33):
            x=cx+u*.044;y=EYE_Y+.052+.008*(1-u*u)-sign*u*.0015
            pts.append((x,y,float(front_surface(x,y)+.003)));r.append(.0004+.0046*(1-u*u))
        m=base.uv_loft(pts,r,12,2);d=np.zeros_like(m.vertices);d[:,1]=.012;add(side+'Brow',m,'hair',0,d)
        # Small downward-facing slits sit under the alar wings. Their plane is
        # tilted away from the frontal camera so they do not read as two dots.
        x=sign*.021;y=1.756;center=np.array((x,y,float(front_surface(x,y)+.0005)))
        m=base.ellipsoid(center,(.0068,.0020,.0014),2)
        tilt=np.deg2rad(27.0);ct=np.cos(tilt);st=np.sin(tilt)
        roll=np.deg2rad(-sign*24.0);cr=np.cos(roll);sr=np.sin(roll)
        rotate_x=np.array([[1.,0.,0.],[0.,ct,-st],[0.,st,ct]])
        rotate_z=np.array([[cr,-sr,0.],[sr,cr,0.],[0.,0.,1.]])
        rotation=rotate_z@rotate_x
        m.vertices=(np.asarray(m.vertices)-center)@rotation.T+center
        add(side+'Nostril',m,'nostril')
    cy=1.709;a=.063;rows=11;cols=49;v=[];f=[];delta=[]
    for i,u in enumerate(np.linspace(-1,1,cols)):
        x=u*a;top=cy+.003+.012*u*u;bottom=cy-.014+.025*u*u
        for t in np.linspace(0,1,rows):
            y=top+(bottom-top)*t;v.append((x,y,float(front_surface(x,y)+.0018)))
            dy=-.008*t*(1-u*u);delta.append((0,dy,float(front_surface(x,y+dy)-front_surface(x,y))))
        if i:
            for j in range(rows-1):
                k=(i-1)*rows+j;b=k+rows;f.extend([[k,b,k+1],[k+1,b,b+1]])
    m=trimesh.Trimesh(vertices=v,faces=f,process=False);add('MouthInterior',m,'mouth',3,np.asarray(delta))
    for upper in (True,False):
        pts=[];r=[]
        for u in np.linspace(-1,1,49):
            x=a*u;y=cy+(.003+.012*u*u if upper else -.014+.025*u*u)
            pts.append((x,y,float(front_surface(x,y)+.003)));r.append(.0004+(.0017 if upper else .0021)*(1-u*u))
        m=base.uv_loft(pts,r,12,2);d=np.zeros_like(m.vertices)
        if not upper:d=jaw_delta(m.vertices)
        add('UpperLip' if upper else 'LowerLip',m,'lip',3,d)
    pts=[];faces=[]
    for u in np.linspace(-.78,.78,33):
        x=a*u;top=cy+.003+.012*u*u
        for y in (top-.001,top-.004*(1-(u/.82)**2)):
            pts.append((x,y,float(front_surface(x,y)+.0025)))
    for i in range(32):
        k=i*2;faces.extend([[k,k+2,k+1],[k+1,k+2,k+3]])
    m=trimesh.Trimesh(vertices=pts,faces=faces,process=False);add('MouthTeeth',m,'white',3,np.zeros_like(m.vertices))
    return specs
