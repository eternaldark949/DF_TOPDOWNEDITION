// ===== LV0 BASEMENT =====
import {pictureStore,pictureLimit,pendingPaints} from './picture-store.mjs';
// WEBGL: the packet contract drawn with WebGL 2. It takes the same frames as the Canvas backend and
// declares the whole vocabulary (WEBGL_CAPABILITIES): a new word is left out of it until it is drawn here, so the
// render system refuses a frame that needs it rather than draw it wrong. Complex shapes use stencil-then-cover: its outline's triangles mark the covered pixels in the
// stencil (by winding, so holes and both fill rules come out as Canvas draws them), then one quad over
// the shape paints those pixels once with its colour, gradient or pattern. Clips are the stencil's top
// bit. Offscreen targets, layers and pictures are framebuffers. Text is drawn as a picture of the line,
// rasterized by the platform's text drawing (canvas.mjs), because WebGL has no text of its own.
import {CAPABILITIES} from './values.mjs';
import {softSteps} from './frame.mjs';
import {packet as normalizePacket,requirements} from './packets.mjs';
import {premultiplied,gradientRamp,readColor} from './colors.mjs';
import {GRAIN_SIZE,grainPixels,grainOffset,GLOWS,glowPlan,glowSizes,bokehPlan,effect,blurPlan,smearSteps} from './effects.mjs';
// the frame copied to the screen unchanged, when it was drawn off screen for a layer's grade alone
const PASS_THROUGH=Object.freeze([effect({type:'grade'})]);
import {flattenGeometry,fillTriangles,strokeTriangles,dashPaths} from './paths.mjs';
import {rasterizeCanvasText,measureCanvasText,pictureDensity} from './canvas.mjs';

/**
 * WebGL's blend functions for each engine blend it draws exactly, as premultiplied colour
 * [source colour, destination colour, source alpha, destination alpha]. `multiply` is exact over an
 * opaque destination (a scene); over a see-through one it is mixed by the shader (MIXES).
 */
const BLEND_FUNCTIONS=Object.freeze({
    normal:['ONE','ONE_MINUS_SRC_ALPHA','ONE','ONE_MINUS_SRC_ALPHA'],
    add:['ONE','ONE','ONE','ONE'],
    multiply:['DST_COLOR','ONE_MINUS_SRC_ALPHA','ONE','ONE_MINUS_SRC_ALPHA'],
    screen:['ONE','ONE_MINUS_SRC_COLOR','ONE','ONE_MINUS_SRC_ALPHA'],
    'source-atop':['DST_ALPHA','ONE_MINUS_SRC_ALPHA','ZERO','ONE'],
    'destination-out':['ZERO','ONE_MINUS_SRC_ALPHA','ZERO','ONE_MINUS_SRC_ALPHA'],
    'destination-over':['ONE_MINUS_DST_ALPHA','ONE','ONE_MINUS_DST_ALPHA','ONE'],
    'destination-in':['ZERO','SRC_ALPHA','ZERO','SRC_ALPHA'],
    'source-in':['DST_ALPHA','ZERO','DST_ALPHA','ZERO'],
    'source-out':['ONE_MINUS_DST_ALPHA','ZERO','ONE_MINUS_DST_ALPHA','ZERO'],
});
/** The blends whose colour depends on what is under each pixel: MIX_FRAGMENT reads it from a copy (#lay) and lays the result as `normal`. */
const MIXES=Object.freeze({multiply:0,overlay:1,'soft-light':2,lighten:3,darken:4});
/** The blends Canvas applies to everything inside the clip, clearing what lies outside the shape (#whole). */
const WIPES=new Set(['source-in','source-out','destination-in']);
/** The blends that can leave an opaque surface see-through. */
const CUTS=new Set([...WIPES,'destination-out']);
const INLINE_KEEP=256;
/** What this backend draws. */
export const WEBGL_CAPABILITIES=Object.freeze(['shape','sprite','text','picture','geometry:rect','geometry:ellipse','geometry:path','gradient:linear','gradient:radial','pattern','clip','shadow','blur','dash','target','layer','effect:grade','effect:rolloff','effect:shadows','effect:blur','effect:motion_blur','effect:aberration','effect:vignette','effect:grain','effect:bloom','effect:fog_glow','effect:star_glow','effect:bokeh','effect:halo','effect:reflection',...[...new Set([...Object.keys(BLEND_FUNCTIONS),...Object.keys(MIXES)])].map(name=>`blend:${name}`)]);
if(WEBGL_CAPABILITIES.some(need=>!CAPABILITIES.includes(need)))throw new Error('WebGL declares a capability the engine does not name');

const VERTEX=`#version 300 es
in vec2 a_position;uniform vec3 u_row0,u_row1;out vec2 v_local;
void main(){v_local=a_position;vec3 p=vec3(a_position,1.);gl_Position=vec4(dot(u_row0,p),dot(u_row1,p),0.,1.);}`;
// Modes: 0 colour, 1 linear gradient, 2 radial gradient (Canvas's two circles), 3 pattern, 4 texture, 5 a texture's alpha in one colour (a shadow).
// Outside a gradient's cone or a pattern that does not repeat the paint is transparent, never discarded:
// the cover pass must still reset the stencil there.
const FRAGMENT=`#version 300 es
precision highp float;in vec2 v_local;
uniform int u_mode;uniform vec4 u_color,u_points,u_uv;uniform vec3 u_pat0,u_pat1;uniform vec2 u_radii,u_repeat;uniform float u_opacity;uniform sampler2D u_texture;out vec4 color;
void main(){
 if(u_mode==0){color=u_color;return;}
 if(u_mode==4){color=texture(u_texture,v_local*u_uv.xy+u_uv.zw)*u_opacity;return;}
 if(u_mode==5){color=u_color*texture(u_texture,v_local*u_uv.xy+u_uv.zw).a;return;}
 if(u_mode==3){vec3 q=vec3(v_local,1.);vec2 uv=vec2(dot(u_pat0,q),dot(u_pat1,q))*u_uv.xy+u_uv.zw;bool out_x=u_repeat.x<.5&&(uv.x<0.||uv.x>1.),out_y=u_repeat.y<.5&&(uv.y<0.||uv.y>1.);color=out_x||out_y?vec4(0):texture(u_texture,uv)*u_opacity;return;}
 float t;
 if(u_mode==1){vec2 d=u_points.zw-u_points.xy;float l=dot(d,d);if(l<1e-12){color=vec4(0);return;}t=dot(v_local-u_points.xy,d)/l;}
 else{
  vec2 cd=u_points.zw-u_points.xy,pd=v_local-u_points.xy;float r0=u_radii.x,dr=u_radii.y-u_radii.x;
  float a=dot(cd,cd)-dr*dr,b=dot(pd,cd)+r0*dr,c=dot(pd,pd)-r0*r0;
  if(abs(a)<1e-6){if(abs(b)<1e-9){color=vec4(0);return;}t=c/(2.*b);if(r0+t*dr<0.){color=vec4(0);return;}}
  else{float q=b*b-a*c;if(q<0.){color=vec4(0);return;}float s=sqrt(q),hi=max((b+s)/a,(b-s)/a),lo=min((b+s)/a,(b-s)/a);
   if(r0+hi*dr>=0.)t=hi;else if(r0+lo*dr>=0.)t=lo;else{color=vec4(0);return;}}
 }
 color=texture(u_texture,vec2(clamp(t,0.,1.)*(255./256.)+.5/256.,.5))*u_opacity;
}`;
// The same paint, mixed with what is under it (u_backdrop, a copy of the surface, pixel for pixel) by u_mix, one of MIXES,
// as Canvas composites it. The part of the colour the destination shows through is left to the `normal` blend, so
// a shape's edges stay as smooth as any other's.
const MIX_FRAGMENT=FRAGMENT.replace('void main(){','uniform sampler2D u_backdrop;uniform int u_mix;\nvoid paint(){')+`
vec3 mixed(vec3 b,vec3 s){
 if(u_mix==0)return b*s;
 if(u_mix==1)return mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,b));
 if(u_mix==2){vec3 d=mix(sqrt(b),((16.*b-12.)*b+4.)*b,step(b,vec3(.25)));return mix(b-(1.-2.*s)*b*(1.-b),b+(2.*s-1.)*(d-b),step(.5,s));}
 return u_mix==3?max(b,s):min(b,s);
}
void main(){
 paint();vec4 s=color,b=texelFetch(u_backdrop,ivec2(gl_FragCoord.xy),0);if(s.a<=0.)return;
 color=vec4(s.rgb*(1.-b.a)+s.a*b.a*mixed(b.a>0.?min(b.rgb/b.a,1.):vec3(0),s.rgb/s.a),s.a);
}`;

// One direction of a Gaussian blur over the top-left `u_region` pixels of a surface `u_size` big, read with
// the surface's rows bottom-up. Taps past the region repeat its edge, which the caller pads with clear pixels.
const MAX_TAPS=24;
const BLUR_FRAGMENT=`#version 300 es
precision highp float;in vec2 v_local;uniform sampler2D u_texture;uniform vec2 u_size,u_region,u_dir;uniform float u_sigma,u_edge;out vec4 color;
void main(){
 vec2 lo=vec2(.5,u_size.y-u_region.y+.5),hi=vec2(u_region.x-.5,u_size.y-.5),at=vec2(v_local.x,u_size.y-v_local.y);
 int r=int(ceil(u_sigma*3.));vec4 sum=vec4(0);float total=0.;
 for(int i=-${MAX_TAPS};i<=${MAX_TAPS};i++){if(i<-r||i>r)continue;float w=exp(-float(i*i)/(2.*u_sigma*u_sigma));vec2 q=at+u_dir*float(i);
  // past the region: its edge (u_edge 0), or clear, mixed in as a linear read past the last pixel would (u_edge 1)
  vec2 inside=u_edge>.5?clamp(q-lo+1.,0.,1.)*clamp(hi+1.-q,0.,1.):vec2(1);
  sum+=texture(u_texture,clamp(q,lo,hi)/u_size)*w*inside.x*inside.y;total+=w;}
 color=sum/total;
}`;
const BLUR_SIGMA=MAX_TAPS/3;   // a wider blur is drawn smaller and stretched back

// One effect over a whole surface, pixel for pixel, matching Canvas's compositing (effects.mjs says what each does).
// u_type 0 grade: u_a (2^exposure, contrast, saturation, tint amount × tint alpha), u_b the tint, u_c the hue colour
// with its amount × alpha in w (laid by Canvas's color blend: the hue's hue and saturation at the pixel's luminosity),
// u_curve the S-curve's amount (the pixel laid on itself by Canvas's overlay).
// 1 vignette: u_a (inner, outer radius in pixels, strength), u_b the colour. 2 grain: u_a (amount, size, offset).
// The light effects' steps, each read linearly from a surface of another size: 3 the bright part, u_a (threshold,
// tinted), u_b the tint (as Canvas's multiply then destination-in does it); 4 a copy times u_a.x (a level halved, or a spread summed);
// 5 the surface plus the four u_glow surfaces at weights u_a, clamped as Canvas's lighter is (u_curve 1: laid by its screen, a soft bloom).
// 12 rolloff: u_a (lift, core), u_b the core's colour.
// 13 the surface with u_glow0 laid over it where a lens effect shows, u_b (clear, feather, band); 15 smeared by 2^u_a.z samples over u_a.xy
// pixels, shown the same way; 14 the surface dimmed by the grain, u_a (vary, patch pixels); 16 the colours spread by u_a.x at a corner,
// as a share of the way there; 17 shadows: u_a (lift, crush, amount), u_b their colour.
// Bokeh's, on surfaces the same size: 6 the brighter of the surface and a copy moved by u_b (laid by Canvas's lighten);
// 7 a copy moved by u_b times u_a.x;
// 8 the surface less u_glow0 at opacity u_a.x, by Canvas's difference blend.
const POST_FRAGMENT=`#version 300 es
precision highp float;uniform sampler2D u_texture,u_grain,u_glow0,u_glow1,u_glow2,u_glow3;uniform int u_type;uniform vec2 u_size;uniform vec4 u_a,u_b,u_c;uniform float u_curve;out vec4 color;
// a pixel of the surface at q (pixels, bottom-up), read linearly, clear past the edges as a shifted Canvas draw is
vec4 edge(vec2 q){vec2 c=clamp(q+.5,0.,1.)*clamp(u_size+.5-q,0.,1.);return texture(u_texture,clamp(q,vec2(.5),u_size-.5)/u_size)*c.x*c.y;}
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec3 setLum(vec3 c,float l){c+=l-lum(c);float L=lum(c),n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b));if(n<0.)c=L+(c-L)*L/(L-n);if(x>1.)c=L+(c-L)*(1.-L)/(x-L);return c;}
vec3 overlay(vec3 b,vec3 s){return mix(2.*b*s,1.-2.*(1.-b)*(1.-s),step(.5,b));}
// Canvas: a source of straight colour s and alpha k composited by blend result m over the pixel, then kept to the pixel's shape
vec4 over(vec3 c,float a,vec3 s,float k,vec3 m){vec3 rgb=s*k*(1.-a)+c*a*(1.-k)+k*a*m;return vec4(rgb,k+a-k*a)*a;}
float dim(vec3 c,float s){return clamp((dot(c,vec3(.2126,.7152,.0722))-.5)*2.*s+.5,0.,1.);}   // the brights (s 1) or the darks (s -1), as Canvas's grayscale, invert and contrast(2) make them
float shown(vec2 p){if(u_b.x<=0.)return 1.;vec2 q=abs(p-.5*u_size);float d=u_b.z>.5?q.y/(.5*u_size.y):length(q)/(.5*length(u_size));return clamp((d-u_b.x)/u_b.y,0.,1.);}
vec4 held(vec2 q){return texture(u_texture,clamp(q,vec2(.5),u_size-.5)/u_size);}
void main(){
 vec2 uv=gl_FragCoord.xy/u_size;
 if(u_type==14){ivec2 g=ivec2(floor(vec2(gl_FragCoord.x,u_size.y-gl_FragCoord.y)/u_a.y))&127;color=texelFetch(u_texture,ivec2(gl_FragCoord.xy),0);color.rgb*=mix(1.,texelFetch(u_grain,g,0).r,u_a.x);return;}
 if(u_type==15){int n=1<<int(u_a.z);vec4 s=vec4(0);for(int i=0;i<256;i++){if(i>=n)break;s+=held(gl_FragCoord.xy+u_a.xy*((float(i)+.5)/float(n)-.5));}color=mix(held(gl_FragCoord.xy),s/float(n),shown(gl_FragCoord.xy));return;}
 if(u_type==16){vec2 o=gl_FragCoord.xy-.5*u_size;vec4 b=held(gl_FragCoord.xy);color=vec4(min(vec3(held(.5*u_size+o/(1.+2.*u_a.x)).r,held(.5*u_size+o/(1.+u_a.x)).g,b.b),vec3(b.a)),b.a);return;}
 if(u_type==4){color=texture(u_texture,uv)*u_a.x;return;}
 if(u_type==7){color=u_a.x*edge(gl_FragCoord.xy-u_b.xy);return;}
 if(u_type==6){vec4 d=edge(gl_FragCoord.xy),c=edge(gl_FragCoord.xy-u_b.xy);vec3 cd=d.a>0.?d.rgb/d.a:vec3(0),cc=c.a>0.?c.rgb/c.a:vec3(0);
  color=vec4(c.rgb*(1.-d.a)+d.rgb*(1.-c.a)+c.a*d.a*max(cd,cc),c.a+d.a-c.a*d.a);return;}
 if(u_type==8){vec4 b=texelFetch(u_texture,ivec2(gl_FragCoord.xy),0),s=texelFetch(u_glow0,ivec2(gl_FragCoord.xy),0);float k=u_a.x*s.a,a=b.a;vec3 cb=a>0.?b.rgb/a:vec3(0),cs=s.a>0.?s.rgb/s.a:vec3(0);
  color=vec4(cs*k*(1.-a)+cb*a*(1.-k)+k*a*abs(cb-cs),k+a-k*a);return;}
 if(u_type==9){color=u_b*texture(u_texture,uv).a;return;}   // the shape in one colour (premultiplied)
 if(u_type==3){vec4 s=texture(u_texture,uv);if(s.a<=0.){color=vec4(0);return;}float a=s.a;vec3 g=clamp((s.rgb/a-u_a.x)/(1.-u_a.x),0.,1.)*a;
  color=vec4(u_a.y>.5?u_b.rgb*(a*(1.-a)+a*g):g,a);return;}
 vec4 src=texelFetch(u_texture,ivec2(gl_FragCoord.xy),0);vec2 at=vec2(gl_FragCoord.x,u_size.y-gl_FragCoord.y);
 if(u_type==13){color=mix(src,texture(u_glow0,uv),shown(gl_FragCoord.xy));return;}
 if(u_type==10){color=min(u_a.x*texture(u_glow0,uv),1.)*(1.-src.a);return;}   // a halo: the spread shape with the shape cut out
 if(u_type==5){vec4 g=u_a.x*texture(u_glow0,uv)+u_a.y*texture(u_glow1,uv)+u_a.z*texture(u_glow2,uv)+u_a.w*texture(u_glow3,uv);if(u_curve>0.){g=min(g,1.);color=src+g-src*g;}else color=min(src+g,1.);return;}
 if(u_type==1){float d=distance(at,u_size*.5),t=clamp((d-u_a.x)/max(u_a.y-u_a.x,1e-6),0.,1.),k=u_a.z*t*u_b.a;color=vec4(u_b.rgb*k,k)+src*(1.-k);return;}
 if(src.a<=0.){color=src;return;}
 vec3 c=src.rgb/src.a;
 if(u_type==17){
  float a=src.a;if(u_a.x>0.){float s=dim(c,-1.)*u_a.x*.75;c=clamp(c/(1.-s),0.,1.);}
  if(u_a.y>0.)c=mix(c,c*dim(c,1.),u_a.y);
  if(u_a.z>0.){vec3 h=u_b.rgb*dim(c,-1.);c=mix(c,c+h-c*h,u_a.z);}
  color=vec4(c*a,a);return;
 }
 if(u_type==12){
  float a=src.a;if(u_a.x>0.){vec4 v=over(c,a,c,u_a.x*a,c+c-c*c);c=v.a>0.?v.rgb/v.a:c;}
  if(u_a.y>0.){vec3 h=u_b.rgb*clamp((dot(c,vec3(.2126,.7152,.0722))-.5)*2.+.5,0.,1.);vec4 v=over(c,a,h,u_a.y*a,c+h-c*h);c=v.a>0.?v.rgb/v.a:c;}
  color=vec4(c*a,a);return;
 }
 if(u_type==0||u_type==11){
  // a layer's grade (11) is done as deeply as the layer covers (u_glow0's alpha × u_b.w, its opacity), as canvas.mjs does it
  float m=u_type==11?texture(u_glow0,uv).a*u_b.w:1.;vec3 c0=c;
  c=clamp(c*u_a.x,0.,1.);c=clamp((c-.5)*u_a.y+.5,0.,1.);float s=u_a.z;
  c=clamp(mat3(.213+.787*s,.213-.213*s,.213-.213*s,.715-.715*s,.715+.285*s,.715-.715*s,.072-.072*s,.072-.072*s,.072+.928*s)*c,0.,1.);
  c=mix(c0,c,m);
  if(u_curve>0.){vec4 v=over(c,src.a,c,u_curve*m*src.a,overlay(c,c));c=v.a>0.?v.rgb/v.a:c;}
  if(u_c.w>0.){vec4 h=over(c,src.a,u_c.rgb,u_c.w*m,setLum(u_c.rgb,lum(c)));c=h.a>0.?h.rgb/h.a:c;}
  color=u_a.w>0.?over(c,src.a,u_b.rgb,u_a.w*m,c*u_b.rgb):vec4(c*src.a,src.a);return;
 }
 ivec2 g=ivec2(floor(at/u_a.y+u_a.zw))&${GRAIN_SIZE-1};vec3 n=texelFetch(u_grain,g,0).rgb;
 color=over(c,src.a,n,u_a.x,overlay(c,n));
}`;

// Screen-space reflection (effects.mjs, reflection): u_texture the picture so far, u_height each pixel's height (red,
// over green: something stands there), u_mask where the floor shines (alpha), u_probe the baked mirror, u_plane
// where a reflection plane draws instead. It marches up in height t: what stands at height t and shows in this
// pixel stands on the floor point F where the pixel is c + (F - c) k(-t) + fall t down the world's y, so it is
// drawn at c + (F - c) k(t); the first such point whose height reaches t is what this pixel mirrors. u_dir is the
// way up the world's y in framebuffer pixels, u_c the camera there, u_a (strength, fall, framebuffer pixels per
// world unit, reach), u_b (ripple px, ripple radians a pixel, time, hmax), u_k (eye, lean; eye 0 draws flat).
const REFLECT_FRAGMENT=`#version 300 es
precision highp float;uniform sampler2D u_texture,u_height,u_mask,u_probe,u_plane;uniform vec2 u_size,u_dir,u_c,u_k;uniform vec4 u_a,u_b;uniform int u_steps,u_planes;out vec4 color;
float K(float z){if(u_k.x<=0.)return 1.;return 1.+(u_k.x/(u_k.x-min(z,u_k.x*.86))-1.)*u_k.y;}
// where what stands at height t and mirrors into the pixel at q0 is drawn
vec2 at(vec2 q0,float t){return u_c+(q0+u_dir*(u_a.y*t*u_a.z)-u_c)*(K(t)/K(-t));}
void main(){
 vec2 p=gl_FragCoord.xy,uv=p/u_size;vec4 src=texelFetch(u_texture,ivec2(p),0),under=texture(u_height,uv);
 float w=texture(u_mask,uv).a*u_a.x*(1.-smoothstep(.25,.75,under.g));if(u_planes>0)w*=1.-texture(u_plane,uv).a;
 if(w<=.002){color=src;return;}
 vec2 q0=p+vec2(u_b.x*sin(p.y*u_b.y+u_b.z*3.),0.);float dt=u_a.w/float(u_steps);vec3 found=vec3(0);float got=0.;
 for(int i=1;i<=64;i++){
  if(i>u_steps)break;float t=dt*float(i);
  vec2 q=at(q0,t);
  if(q.x<0.||q.y<0.||q.x>u_size.x||q.y>u_size.y)break;
  vec4 h=texture(u_height,q/u_size);if(h.g<.5)continue;
  float z=u_b.w*h.r/h.g;if(z<t-dt||z>t+dt*2.+12.)continue;   // higher than that is an overhang the ray passes under
  float lo=t-dt,hi=t;for(int k=0;k<5;k++){float m=.5*(lo+hi);vec4 g=texture(u_height,at(q0,m)/u_size);if(g.g>=.5&&u_b.w*g.r/g.g>=m-1.)hi=m;else lo=m;}   // the crossing, found closer
  found=texture(u_texture,at(q0,hi)/u_size).rgb;got=1.-.7*hi/u_a.w;break;
 }
 vec3 probe=texture(u_probe,q0/u_size).rgb;
 vec3 r=found*got+probe*(1.-got);
 color=vec4(min(src.rgb+w*r,vec3(src.a)),src.a);
}`;

const IDENTITY=Object.freeze([1,0,0,1,0,0]);
const multiply=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
const scaled=(m,sx,sy)=>[m[0]*sx,m[1]*sy,m[2]*sx,m[3]*sy,m[4]*sx,m[5]*sy];
const scaleOf=m=>Math.max(Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3]),1e-6);
const quad=(l,t,r,b)=>new Float32Array([l,t,r,t,l,b,r,t,r,b,l,b]);
function bounds(triangles){let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;for(let i=0;i<triangles.length;i+=2){const x=triangles[i],y=triangles[i+1];if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;}return l<=r?quad(l,t,r,b):null;}
function decodeImage(url){
    if(typeof Image==='undefined')throw new Error('Supply an image decoder on this platform');
    return new Promise((resolve,reject)=>{const image=new Image();image.crossOrigin='anonymous';image.onload=()=>resolve(image);image.onerror=()=>reject(new Error(`Cannot decode image: ${url.slice(0,100)}`));image.src=url;});
}
// Least recently used first: a Map read moves its entry to the back.
function touch(map,key){const value=map.get(key);if(value!==undefined){map.delete(key);map.set(key,value);}return value;}

// Draw only simple, solid fills with non-overlapping fans directly.
// A triangle qualifies. For a four-point path both triangles
// must lie on opposite sides of the shared diagonal. Keep other paths on the stencil.
function directFill(triangles){
    if(triangles.length===6)return true;
    if(triangles.length!==12)return false;
    const t=triangles;
    if(t[0]!==t[6]||t[1]!==t[7]||t[4]!==t[8]||t[5]!==t[9])return false;
    const dx=t[4]-t[0],dy=t[5]-t[1];
    return (dx*(t[3]-t[1])-dy*(t[2]-t[0]))*(dx*(t[11]-t[1])-dy*(t[10]-t[0]))<0;
}
const SCREEN_QUAD=quad(-1,-1,1,1);
const MESH_BYTES=4*1048576,MESH_COUNT=1024,STREAM_FLOATS=65536;
function sameClips(a,b){
    return a.length===b.length&&a.every((clip,i)=>clip.triangles===b[i].triangles&&clip.rule===b[i].rule&&clip.matrix.every((v,j)=>v===b[i].matrix[j]));
}

/** WebGL 2 implementation of the packet contract. The context and every GPU handle stay private. */
export class webglRenderer {
    #surface=null;#gl=null;#viewport=null;#main=null;#program=null;#uniforms={};#plainPaint=null;#mixPaint=null;#backdropCopy=null;#isolated=null;#buffer=null;#vao=null;#samplers=null;#samples=0;#maxTexture=4096;
    #resources=new Map();#ramps=new Map();#texts=new Map();#pictures;#vectorPictures=new Set();#layer=null;#bound=null;
    #decodeImage;#createSurface;#densities;#disposed=false;#generation=0;#blurProgram=null;#blurUniforms={};#scratch=null;#postProgram=null;#postUniforms={};#reflectProgram=null;#reflectUniforms={};#view=null;#post=null;#spare=null;#graded=null;#grain=null;#frames=0;#glows=new Map();
    /**
     * `decode_image(url)` gives an image WebGL can upload (default: the browser's Image); `create_surface(w, h)`
     * makes the 2D surfaces text is rasterized on (default: canvas.mjs's). Pictures are painted at the first of
     * `densities` (device pixels per local unit) the view needs, kept up to `max_picture_bytes` under the shared retention policy.
     */
    constructor({decode_image=decodeImage,create_surface,max_picture_bytes=pictureLimit(),densities=[.25,.5,1,1.5,2,3,4]}={}){
        if(!Array.isArray(densities)||!densities.length||densities.some((d,i)=>!(d>0)||(i&&d<=densities[i-1])))throw new TypeError('Densities must rise');
        if(!(max_picture_bytes>0))throw new TypeError('Pictures need a memory budget');
        this.#decodeImage=decode_image;this.#createSurface=create_surface;this.#pictures=new pictureStore(max_picture_bytes,texture=>this.#gl.deleteTexture(texture));this.#densities=[...densities];
    }
    get capabilities(){return WEBGL_CAPABILITIES;}
    /** One line of text's width, ascent and descent: text is rasterized by the platform, so it measures as the Canvas backend does. */
    measureText(text,font={}){return measureCanvasText(text,font,this.#createSurface?{create_surface:this.#createSurface}:{});}
    initialize(surface,{viewport}){
        if(this.#disposed||this.#gl)throw new Error('Renderer cannot initialize twice');
        if(!surface||typeof surface.getContext!=='function')throw new TypeError('WebGL renderer requires a surface');
        const gl=surface.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,stencil:true,depth:false,preserveDrawingBuffer:false});
        if(!gl)throw new Error('WebGL 2 context unavailable');
        if(!gl.getContextAttributes()?.stencil)throw new Error('WebGL context has no stencil buffer');
        this.#surface=surface;this.#gl=gl;this.#setup();this.resize(viewport);
    }
    #setup(){
        const gl=this.#gl,shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(`WebGL shader: ${gl.getShaderInfoLog(s)}`);return s;};
        const painter=(source,names=[])=>{
            const program=gl.createProgram(),uniforms={};gl.attachShader(program,shader(gl.VERTEX_SHADER,VERTEX));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,source));gl.bindAttribLocation(program,0,'a_position');gl.linkProgram(program);
            if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(`WebGL program: ${gl.getProgramInfoLog(program)}`);
            gl.useProgram(program);for(const name of ['u_row0','u_row1','u_mode','u_color','u_points','u_uv','u_pat0','u_pat1','u_radii','u_repeat','u_opacity','u_texture',...names])uniforms[name]=gl.getUniformLocation(program,name);
            gl.uniform1i(uniforms.u_texture,0);return {program,uniforms};
        };
        this.#plainPaint=painter(FRAGMENT);this.#mixPaint=painter(MIX_FRAGMENT,['u_backdrop','u_mix']);gl.uniform1i(this.#mixPaint.uniforms.u_backdrop,1);
        const blur=gl.createProgram();gl.attachShader(blur,shader(gl.VERTEX_SHADER,VERTEX));gl.attachShader(blur,shader(gl.FRAGMENT_SHADER,BLUR_FRAGMENT));gl.bindAttribLocation(blur,0,'a_position');gl.linkProgram(blur);
        if(!gl.getProgramParameter(blur,gl.LINK_STATUS))throw new Error(`WebGL program: ${gl.getProgramInfoLog(blur)}`);
        this.#blurProgram=blur;gl.useProgram(blur);for(const name of ['u_row0','u_row1','u_texture','u_size','u_region','u_dir','u_sigma','u_edge'])this.#blurUniforms[name]=gl.getUniformLocation(blur,name);gl.uniform1i(this.#blurUniforms.u_texture,0);
        const post=gl.createProgram();gl.attachShader(post,shader(gl.VERTEX_SHADER,VERTEX));gl.attachShader(post,shader(gl.FRAGMENT_SHADER,POST_FRAGMENT));gl.bindAttribLocation(post,0,'a_position');gl.linkProgram(post);
        if(!gl.getProgramParameter(post,gl.LINK_STATUS))throw new Error(`WebGL program: ${gl.getProgramInfoLog(post)}`);
        this.#postProgram=post;gl.useProgram(post);for(const name of ['u_row0','u_row1','u_texture','u_grain','u_type','u_size','u_a','u_b','u_c','u_curve','u_glow0','u_glow1','u_glow2','u_glow3'])this.#postUniforms[name]=gl.getUniformLocation(post,name);gl.uniform1i(this.#postUniforms.u_texture,0);gl.uniform1i(this.#postUniforms.u_grain,1);for(let i=0;i<4;i++)gl.uniform1i(this.#postUniforms[`u_glow${i}`],2+i);
        const reflect=gl.createProgram();gl.attachShader(reflect,shader(gl.VERTEX_SHADER,VERTEX));gl.attachShader(reflect,shader(gl.FRAGMENT_SHADER,REFLECT_FRAGMENT));gl.bindAttribLocation(reflect,0,'a_position');gl.linkProgram(reflect);
        if(!gl.getProgramParameter(reflect,gl.LINK_STATUS))throw new Error(`WebGL program: ${gl.getProgramInfoLog(reflect)}`);
        this.#reflectProgram=reflect;gl.useProgram(reflect);for(const name of ['u_row0','u_row1','u_texture','u_height','u_mask','u_probe','u_plane','u_size','u_dir','u_c','u_k','u_a','u_b','u_steps','u_planes'])this.#reflectUniforms[name]=gl.getUniformLocation(reflect,name);
        ['u_texture','u_height','u_mask','u_probe','u_plane'].forEach((name,i)=>gl.uniform1i(this.#reflectUniforms[name],i));
        this.#painter(this.#plainPaint);
        this.#vao=gl.createVertexArray();gl.bindVertexArray(this.#vao);this.#buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.#buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
        const sampler=wrap=>{const s=gl.createSampler();gl.samplerParameteri(s,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.samplerParameteri(s,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.samplerParameteri(s,gl.TEXTURE_WRAP_S,wrap);gl.samplerParameteri(s,gl.TEXTURE_WRAP_T,wrap);return s;};
        this.#samplers={clamp:sampler(gl.CLAMP_TO_EDGE),repeat:sampler(gl.REPEAT)};
        this.#samples=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)||0);this.#maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE)||4096;
        gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.enable(gl.STENCIL_TEST);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
        this.#main={width:1,height:1,fbo:null,flip:false,open:true};
    }
    #live(){if(this.#disposed||!this.#gl)throw new Error('WebGL renderer is not initialized');}
    getSurfaceBounds(){this.#live();const r=this.#surface.getBoundingClientRect?.();return Object.freeze(r?{left:r.left,top:r.top,width:r.width,height:r.height}:{left:0,top:0,width:this.#viewport.width,height:this.#viewport.height});}
    resize(viewport){
        this.#live();const w=Math.max(1,Math.round(viewport.width*viewport.pixel_ratio)),h=Math.max(1,Math.round(viewport.height*viewport.pixel_ratio));
        if(this.#surface.width!==w)this.#surface.width=w;if(this.#surface.height!==h)this.#surface.height=h;this.#main.width=w;this.#main.height=h;this.#viewport=viewport;
    }

    // ----- GPU objects -----
    #texture(width,height,{pixels=null,image=null}={}){
        const gl=this.#gl,texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
        if(image){gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);}finally{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);}}
        else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        return texture;
    }
    // A surface to draw into: a texture to sample, drawn through a multisampled buffer with its own stencil and
    // resolved into the texture after each pass. Its rows run bottom-up, so sampling it flips v.
    #target(width,height){
        const gl=this.#gl;if(width>this.#maxTexture||height>this.#maxTexture)throw new Error(`Render target larger than ${this.#maxTexture}px`);
        const texture=this.#texture(width,height),resolve=gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER,resolve);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
        const target={width,height,texture,resolve,fbo:resolve,color:null,stencil:gl.createRenderbuffer(),flip:true,open:true};   // `open`: it may be see-through somewhere
        if(this.#samples>0){
            target.fbo=gl.createFramebuffer();target.color=gl.createRenderbuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);
            gl.bindRenderbuffer(gl.RENDERBUFFER,target.color);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,this.#samples,gl.RGBA8,width,height);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,target.color);
            gl.bindRenderbuffer(gl.RENDERBUFFER,target.stencil);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,this.#samples,gl.DEPTH24_STENCIL8,width,height);
        }else{gl.bindRenderbuffer(gl.RENDERBUFFER,target.stencil);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH24_STENCIL8,width,height);}
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,target.stencil);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){this.#freeTarget(target);throw new Error('WebGL render target incomplete');}
        this.#bound=null;this.#bind(target);gl.clearColor(0,0,0,0);gl.clearStencil(0);gl.stencilMask(0xff);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);this.#resolve(target);
        return target;
    }
    #freeTarget(target){const gl=this.#gl;if(target.texture)gl.deleteTexture(target.texture);if(target.fbo!==target.resolve)gl.deleteFramebuffer(target.fbo);gl.deleteFramebuffer(target.resolve);if(target.color)gl.deleteRenderbuffer(target.color);gl.deleteRenderbuffer(target.stencil);if(this.#bound===target)this.#bound=null;}
    #bind(target){const gl=this.#gl;if(this.#bound===target)return;gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);gl.viewport(0,0,target.width,target.height);this.#bound=target;}
    #resolve(target){
        if(target.fbo===target.resolve||target.fbo===null)return;const gl=this.#gl;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,target.fbo);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target.resolve);
        gl.blitFramebuffer(0,0,target.width,target.height,0,0,target.width,target.height,gl.COLOR_BUFFER_BIT,gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.#bound?.fbo??null);
    }

    // ----- Resources -----
    async registerResource(id,descriptor){
        this.#live();const generation=this.#generation;let entry={descriptor};
        try{
            if(descriptor.type==='image'){
                if(descriptor.url){const image=await this.#decodeImage(descriptor.url);if(this.#disposed||generation!==this.#generation){image.close?.();throw new Error('Resource creation was cancelled');}
                    try{entry.width=image.naturalWidth||image.width;entry.height=image.naturalHeight||image.height;entry.texture=this.#texture(entry.width,entry.height,{image});}finally{image.close?.();}}
                else{
                    const bytes=new Uint8Array(descriptor.pixels.length);for(let i=0;i<bytes.length;i+=4){const a=descriptor.pixels[i+3]/255;bytes[i]=Math.round(descriptor.pixels[i]*a);bytes[i+1]=Math.round(descriptor.pixels[i+1]*a);bytes[i+2]=Math.round(descriptor.pixels[i+2]*a);bytes[i+3]=descriptor.pixels[i+3];}
                    entry.width=descriptor.width;entry.height=descriptor.height;entry.texture=this.#texture(entry.width,entry.height,{pixels:bytes});
                }
                entry.flip=false;
            }else if(descriptor.type==='target'){entry.target=this.#target(descriptor.width,descriptor.height);entry.texture=entry.target.texture;entry.width=descriptor.width;entry.height=descriptor.height;entry.flip=true;}
            else if(descriptor.type==='geometry')entry.flat=new Map();
            if(this.#disposed||generation!==this.#generation)throw new Error('Resource creation was cancelled');
            const old=this.#resources.get(id);this.#resources.set(id,entry);entry=null;if(old)this.#release(old);
        }finally{if(entry&&!this.#disposed)this.#release(entry);}
    }
    #release(entry){if(entry.target)this.#freeTarget(entry.target);else if(entry.texture)this.#gl.deleteTexture(entry.texture);}
    releaseResource(id){const entry=this.#resources.get(id);if(!entry)return;this.#resources.delete(id);this.#release(entry);}
    #descriptor=(id,types)=>{const entry=this.#resources.get(id),kinds=Array.isArray(types)?types:[types];if(!entry||!kinds.includes(entry.descriptor.type))throw new Error(`Missing or incompatible rendering resource: ${id}`);return entry.descriptor;};

    // ----- Drawing -----
    #meshes=new Map();#meshBytes=0;#stream=null;
    #draw(vertices,offsets=null){
        const gl=this.#gl;
        if(!offsets)gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES,offsets?offsets.get(vertices):0,vertices.length/2);
    }
    #rows(m){const gl=this.#gl,t=this.#bound,W=t.width,H=t.height;gl.uniform3f(this.#uniforms.u_row0,2*m[0]/W,2*m[2]/W,2*m[4]/W-1);gl.uniform3f(this.#uniforms.u_row1,-2*m[1]/H,-2*m[3]/H,1-2*m[5]/H);}
    #painter({program,uniforms}){this.#program=program;this.#uniforms=uniforms;this.#gl.useProgram(program);}
    #blend(name){const gl=this.#gl,f=BLEND_FUNCTIONS[name]??(name in MIXES?BLEND_FUNCTIONS.normal:null);if(!f)throw new Error(`Renderer capability unavailable: blend:${name}`);if(CUTS.has(name))this.#bound.open=true;gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl[f[0]],gl[f[1]],gl[f[2]],gl[f[3]]);}
    /**
     * Paints `vertices` under the matrix `m` by `blend` (its #blend already set): `paint()` sets the colour. A blend
     * that depends on what is under it first takes a copy of that part of the surface.
     */
    #lay(blend,m,vertices,paint,offsets=null,phase=null){
        const mixed=blend in MIXES&&(blend!=='multiply'||this.#bound.open);
        if(!mixed){phase?.('rendering.backend.styles');paint();phase?.('rendering.backend.webgl');this.#draw(vertices,offsets);return;}
        const gl=this.#gl;phase?.('rendering.backend.composite');
        const under=this.#backdrop(m,vertices);if(!under)return;
        this.#painter(this.#mixPaint);
        try{
            this.#blend('normal');gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,under);gl.activeTexture(gl.TEXTURE0);gl.uniform1i(this.#uniforms.u_mix,MIXES[blend]);
            this.#rows(m);phase?.('rendering.backend.styles');paint();phase?.('rendering.backend.webgl');this.#draw(vertices,offsets);
        }finally{   // left bound, it would be a loop when an effect draws into the surface it came from
            gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);this.#painter(this.#plainPaint);this.#blend(blend);
        }
    }
    // The bound surface as it is now where `vertices` land, as a texture the same size, or null when they all land off it.
    #backdrop(m,vertices){
        const gl=this.#gl,target=this.#bound,{width:W,height:H}=target;let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
        for(let i=0;i<vertices.length;i+=2){const x=m[0]*vertices[i]+m[2]*vertices[i+1]+m[4],y=m[1]*vertices[i]+m[3]*vertices[i+1]+m[5];if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;}
        const x0=Math.max(0,Math.floor(l)-1),x1=Math.min(W,Math.ceil(r)+1),y0=Math.max(0,H-Math.ceil(b)-1),y1=Math.min(H,H-Math.floor(t)+1);if(!(x1>x0&&y1>y0))return null;
        if(target.fbo&&target.fbo!==target.resolve){   // its own texture is not what it is drawn into, so it can hold the copy
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,target.resolve);gl.blitFramebuffer(x0,y0,x1,y1,x0,y0,x1,y1,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);return target.texture;
        }
        let copy=this.#backdropCopy;gl.activeTexture(gl.TEXTURE1);
        if(!copy||copy.width<W||copy.height<H){
            const w=Math.max(W,copy?.width??0),h=Math.max(H,copy?.height??0);if(copy)gl.deleteTexture(copy.texture);
            copy=this.#backdropCopy={width:w,height:h,texture:this.#texture(w,h)};
        }else gl.bindTexture(gl.TEXTURE_2D,copy.texture);
        gl.copyTexSubImage2D(gl.TEXTURE_2D,0,x0,y0,x0,y0,x1-x0,y1-y0);gl.activeTexture(gl.TEXTURE0);return copy.texture;
    }
    /**
     * Runs `draw` on a clear surface the size of the bound one and returns `use(texture surface)` with the first bound
     * again. The surface is kept; drawing that needs another meanwhile gets its own.
     */
    #isolate(draw,use){
        const back=this.#bound,held=this.#isolated;this.#isolated=null;
        const surface=this.#sized(held,back.width,back.height,true);
        try{this.#bind(surface);this.#clear('transparent');draw();this.#resolve(surface);this.#bind(back);use(surface);}
        finally{this.#bind(back);if(this.#isolated)this.#freeTarget(surface);else this.#isolated=surface;}
    }
    // Lays the whole of an isolated surface on the bound one, under its clips.
    #layIsolated({texture,width:W,height:H},blend,clipped){this.#blend(blend);this.#rows(IDENTITY);this.#direct(clipped);this.#lay(blend,IDENTITY,quad(0,0,W,H),()=>this.#texturePaint(texture,[1/W,-1/H,0,1],1));}
    // Whether a sprite covers the whole bound surface, so nothing lies outside it (a mask laid over a target).
    #fills(d,m){
        if(d.type!=='sprite'||Math.abs(m[1])>1e-6||Math.abs(m[2])>1e-6)return false;
        const [w,h]=d.size,x=m[4]-w*d.origin[0]*m[0],y=m[5]-h*d.origin[1]*m[3],X=x+w*m[0],Y=y+h*m[3],{width:W,height:H}=this.#bound;
        return Math.min(x,X)<=.01&&Math.min(y,Y)<=.01&&Math.max(x,X)>=W-.01&&Math.max(y,Y)>=H-.01;
    }
    #ramp(stops){
        const key=JSON.stringify(stops);let texture=touch(this.#ramps,key);
        if(!texture){texture=this.#texture(256,1,{pixels:gradientRamp(stops,256)});this.#ramps.set(key,texture);if(this.#ramps.size>128){const [first,old]=this.#ramps.entries().next().value;this.#gl.deleteTexture(old);this.#ramps.delete(first);}}
        return texture;
    }
    #paint(paint,opacity){
        const gl=this.#gl,u=this.#uniforms;
        if(typeof paint==='string'){gl.uniform1i(u.u_mode,0);gl.uniform4fv(u.u_color,premultiplied(paint,opacity));return;}
        gl.uniform1f(u.u_opacity,opacity);gl.activeTexture(gl.TEXTURE0);
        if(paint.type==='pattern'){
            const image=this.#resources.get(paint.image);gl.uniform1i(u.u_mode,3);gl.bindTexture(gl.TEXTURE_2D,image.texture);gl.bindSampler(0,this.#samplers.repeat);
            // Pattern pixels from the shape's local space: the inverse of the pattern's matrix. A target is stored upside down.
            const [a,b,c,d,e,f]=paint.matrix??[1,0,0,1,0,0],det=a*d-b*c;gl.uniform3f(u.u_pat0,d/det,-c/det,(c*f-d*e)/det);gl.uniform3f(u.u_pat1,-b/det,a/det,(b*e-a*f)/det);
            if(image.flip)gl.uniform4f(u.u_uv,1/image.width,-1/image.height,0,1);else gl.uniform4f(u.u_uv,1/image.width,1/image.height,0,0);gl.uniform2f(u.u_repeat,paint.repeat==='repeat'||paint.repeat==='repeat-x'?1:0,paint.repeat==='repeat'||paint.repeat==='repeat-y'?1:0);return;
        }
        gl.uniform1i(u.u_mode,paint.type==='linear'?1:2);gl.uniform4f(u.u_points,...paint.from,...paint.to);gl.uniform2f(u.u_radii,paint.inner_radius??0,paint.outer_radius??0);
        gl.bindTexture(gl.TEXTURE_2D,this.#ramp(paint.stops));gl.bindSampler(0,this.#samplers.clamp);
    }
    #texturePaint(texture,uv,opacity){const gl=this.#gl,u=this.#uniforms;gl.uniform1i(u.u_mode,4);gl.uniform1f(u.u_opacity,opacity);gl.uniform4fv(u.u_uv,uv);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);gl.bindSampler(0,this.#samplers.clamp);}
    // The stencil: bit 7 is the clip, bits 0-6 a shape's coverage, always zero again between shapes.
    #mark(clipped,stroke,rule){
        const gl=this.#gl;gl.colorMask(false,false,false,false);gl.stencilMask(0x7f);
        if(stroke){gl.stencilFunc(clipped?gl.EQUAL:gl.ALWAYS,clipped?0x81:1,clipped?0x80:0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);}
        else{gl.stencilFunc(clipped?gl.EQUAL:gl.ALWAYS,clipped?0x80:0,clipped?0x80:0xff);if(rule==='evenodd')gl.stencilOp(gl.KEEP,gl.KEEP,gl.INVERT);else{gl.stencilOpSeparate(gl.FRONT,gl.KEEP,gl.KEEP,gl.INCR_WRAP);gl.stencilOpSeparate(gl.BACK,gl.KEEP,gl.KEEP,gl.DECR_WRAP);}}
    }
    #cover(){const gl=this.#gl;gl.colorMask(true,true,true,true);gl.stencilMask(0x7f);gl.stencilFunc(gl.NOTEQUAL,0,0x7f);gl.stencilOp(gl.KEEP,gl.KEEP,gl.ZERO);}
    #direct(clipped){const gl=this.#gl;gl.colorMask(true,true,true,true);gl.stencilMask(0);gl.stencilFunc(clipped?gl.EQUAL:gl.ALWAYS,clipped?0x80:0,clipped?0x80:0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);}
    #flatten(entry,g,m){
        const tolerance=.25/scaleOf(m);if(!entry)return flattenGeometry(g,tolerance);
        const bucket=2**Math.floor(Math.log2(tolerance));let paths=entry.flat.get(bucket);if(!paths){paths=flattenGeometry(g,bucket);if(entry.flat.size>6)entry.flat.clear();entry.flat.set(bucket,paths);}return paths;
    }
    #geometry(id,inline){return id?{entry:this.#resources.get(id),g:this.#resources.get(id).descriptor.geometry}:{entry:null,g:inline};}
    // Packets are pooled. Key the triangles by their actual inputs, never by a
    // packet's identity. Straight edges can share a mesh across scales unless
    // round caps or joins need a different number of segments.
    #mesh(entry,g,m,material=null){
        const stroke=material&&material.stroke!==null&&material.stroke_width>0;
        const fill=!material||material.fill!==null,tolerance=.25/scaleOf(m);
        const curved=g.type==='ellipse'||g.radius>0||g.commands?.some(c=>c[0]==='ellipse'||c[0]==='quadratic'||c[0]==='cubic');
        const flat=curved?(entry?2**Math.floor(Math.log2(tolerance)):tolerance):0;
        const pen=stroke?[material.stroke_width,material.line_cap,material.line_join,material.dash,material.dash_offset,
            material.line_cap==='round'||material.line_join==='round'?tolerance:0]:null;
        // Curves keep stencil coverage at their edges. Gradients and patterns
        // keep the same interpolation across the original cover quad.
        const solid=typeof material?.fill==='string'&&!curved&&readColor(material.fill)[3]===1;
        const key=JSON.stringify([g.type,g.commands??g.size??g.radii,g.radius,flat,fill,solid,pen]);
        const cached=touch(this.#meshes,key);if(cached)return cached;
        const paths=this.#flatten(entry,g,m),mesh={};
        let bytes=key.length*2;
        if(fill){
            mesh.fill=fillTriangles(paths);bytes+=mesh.fill.byteLength;
            if(!solid||!directFill(mesh.fill))mesh.cover=bounds(mesh.fill);
        }
        if(stroke){
            const lines=material.dash.length?dashPaths(paths,material.dash,material.dash_offset):paths;
            mesh.stroke=strokeTriangles(lines,{width:material.stroke_width,line_cap:material.line_cap,line_join:material.line_join,tolerance});
            mesh.border=bounds(mesh.stroke);bytes+=mesh.stroke.byteLength;
        }
        bytes+=(mesh.cover?.byteLength??0)+(mesh.border?.byteLength??0);
        if(bytes<=MESH_BYTES){
            while(this.#meshBytes+bytes>MESH_BYTES||this.#meshes.size>=MESH_COUNT){
                const [old,item]=this.#meshes.entries().next().value;
                this.#meshBytes-=item.bytes;this.#meshes.delete(old);
            }
            mesh.bytes=bytes;this.#meshBytes+=bytes;this.#meshes.set(key,mesh);
        }
        return mesh;
    }
    // Each clip narrows bit 7 to where it and every clip before it cover.
    #clip(clips,offsets=null){
        const gl=this.#gl;
        clips.forEach(({entry,g,matrix,rule,triangles},index)=>{
            triangles??=this.#mesh(entry,g,matrix).fill;
            this.#mark(index>0,false,rule);this.#rows(matrix);if(triangles.length)this.#draw(triangles,offsets);
            gl.stencilMask(0xff);gl.stencilFunc(gl.NOTEQUAL,0x80,0x7f);gl.stencilOp(gl.ZERO,gl.ZERO,gl.REPLACE);gl.uniform3f(this.#uniforms.u_row0,1,0,0);gl.uniform3f(this.#uniforms.u_row1,0,1,0);this.#draw(SCREEN_QUAD,offsets);
        });
    }
    #clearStencil(){const gl=this.#gl;gl.stencilMask(0xff);gl.clearStencil(0);gl.clear(gl.STENCIL_BUFFER_BIT);}
    #shape(mesh,rule,m,material,clipped,opacity,blend,phase,offsets=null){
        this.#rows(m);
        if(mesh.fill?.length){
            phase?.('rendering.backend.webgl');
            if(mesh.cover){this.#mark(clipped,false,rule);this.#draw(mesh.fill,offsets);this.#cover();}
            else this.#direct(clipped);
            this.#lay(blend,m,mesh.cover??mesh.fill,()=>this.#paint(material.fill,opacity),offsets,phase);
        }
        if(mesh.border){
            this.#rows(m);
            phase?.('rendering.backend.webgl');this.#mark(clipped,true);this.#draw(mesh.stroke,offsets);this.#cover();
            this.#lay(blend,m,mesh.border,()=>this.#paint(material.stroke,opacity),offsets,phase);
        }
    }
    // One upload for the distinct vertex arrays in a run. Preserve draw order
    // and each shape's paint, transform and blend. Only the top stencil bit can
    // survive between shapes, and only while the whole clip stack matches.
    #flush(run,phase){
        if(!run.length)return;
        phase?.('rendering.backend.webgl');
        const offsets=new Map();
        let floats=0;
        const add=v=>{if(v?.length&&!offsets.has(v)){offsets.set(v,floats/2);floats+=v.length;}};
        for(const {mesh,clips} of run){
            if(clips.length){add(SCREEN_QUAD);for(const clip of clips)add(clip.triangles);}
            add(mesh.fill);add(mesh.cover);add(mesh.stroke);add(mesh.border);
        }
        if(!floats){run.length=0;return;}
        const data=floats>STREAM_FLOATS?new Float32Array(floats):(this.#stream??=new Float32Array(STREAM_FLOATS));
        for(const [v,first] of offsets)data.set(v,first*2);
        const gl=this.#gl;
        gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,floats),gl.STREAM_DRAW);
        let active=[];
        try{
            for(const {mesh,rule,m,material,clips,opacity,blend} of run){
                if(!sameClips(active,clips)){
                    phase?.('rendering.backend.clipping');
                    if(active.length)this.#clearStencil();
                    active=clips;if(active.length)this.#clip(active,offsets);
                }
                phase?.('rendering.backend.styles');this.#blend(blend);
                this.#shape(mesh,rule,m,material,clips.length>0,opacity,blend,phase,offsets);
            }
        }finally{
            if(active.length){phase?.('rendering.backend.clipping');this.#clearStencil();}
            run.length=0;
        }
    }
    // A sprite's own pixels as a texture, uploaded once per data array; the least recently drawn of more than INLINE_KEEP go.
    #inlined=new Map();
    #inline(p){
        let entry=this.#inlined.get(p.data);
        if(entry){this.#inlined.delete(p.data);this.#inlined.set(p.data,entry);return entry;}
        const gl=this.#gl;gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
        try{entry={width:p.width,height:p.height,texture:this.#texture(p.width,p.height,{pixels:p.data instanceof Uint8Array?p.data:new Uint8Array(p.data.buffer,p.data.byteOffset,p.data.length)})};}finally{gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);}
        this.#inlined.set(p.data,entry);
        while(this.#inlined.size>INLINE_KEEP){const [key,old]=this.#inlined.entries().next().value;gl.deleteTexture(old.texture);this.#inlined.delete(key);}
        return entry;
    }
    #sprite(d,m,clipped,opacity,blend){
        const image=d.pixels?this.#inline(d.pixels):this.#resources.get(d.resource_id),[w,h]=d.size,x0=-w*d.origin[0],y0=-h*d.origin[1],[sx,sy,sw,sh]=d.source??[0,0,image.width,image.height];
        let su=sw/(w*image.width),ou=(sx-x0*sw/w)/image.width,sv=sh/(h*image.height),ov=(sy-y0*sh/h)/image.height;if(image.flip){sv=-sv;ov=1-ov;}
        this.#rows(m);this.#direct(clipped);this.#lay(blend,m,quad(x0,y0,x0+w,y0+h),()=>this.#texturePaint(image.texture,[su,sv,ou,ov],opacity));
    }
    #text(d,m,material,clipped,opacity,blend){
        if(material.fill?.type==='pattern'||material.stroke?.type==='pattern'){
            for(const [part,other] of [['fill','stroke'],['stroke','fill']])if(material[part]!==null&&(part==='fill'||material.stroke_width>0))this.#textPart(d,m,{...material,[other]:null},material[part],clipped,opacity,blend);
            return;
        }
        const line=this.#textLine(d,m,material);if(!line)return;
        this.#rows(m);this.#direct(clipped);this.#lay(blend,m,quad(line.x,line.y,line.x+line.width,line.y+line.height),()=>this.#texturePaint(line.texture,[1/line.width,1/line.height,-line.x/line.width,-line.y/line.height],opacity));
    }
    // A line's fill or its outline alone. In a pattern: the line on a surface of its own, the pattern laid where it is.
    #textPart(d,m,material,paint,clipped,opacity,blend){
        if(paint.type!=='pattern'){this.#blend(blend);this.#text(d,m,material,clipped,opacity,blend);return;}
        const line=this.#textLine(d,m,material);if(!line)return;
        this.#isolate(()=>{
            this.#blend('normal');this.#text(d,m,{...material,fill:material.fill&&'#fff',stroke:material.stroke&&'#fff'},false,1,'normal');
            this.#blend('source-in');this.#rows(m);this.#direct(false);this.#paint(paint,opacity);this.#draw(quad(line.x,line.y,line.x+line.width,line.y+line.height));
        },surface=>this.#layIsolated(surface,blend,clipped));
    }
    // (a pattern counts as white here: #text lays it over the line)
    #textLine(d,m,material){
        if(material.fill?.type==='pattern'||material.stroke?.type==='pattern')material={...material,fill:material.fill?.type==='pattern'?'#fff':material.fill,stroke:material.stroke?.type==='pattern'?'#fff':material.stroke};
        const scale=2**(Math.ceil(Math.log2(scaleOf(m))*4)/4),paint=p=>p===null||typeof p==='string'?p:JSON.stringify(p);
        const key=JSON.stringify([d.text,d.font,d.align,d.baseline,paint(material.fill),paint(material.stroke),material.stroke_width,material.line_cap,material.line_join,material.dash,material.dash_offset,scale]);
        let line=touch(this.#texts,key);
        if(line===undefined){
            const raster=rasterizeCanvasText(d.text,d.font,{align:d.align,baseline:d.baseline,material},scale,{max_size:this.#maxTexture,...(this.#createSurface?{create_surface:this.#createSurface}:{})});
            line=null;if(raster){try{line={texture:this.#texture(raster.surface.width,raster.surface.height,{image:raster.surface}),x:raster.x,y:raster.y,width:raster.width,height:raster.height};}finally{raster.surface.width=0;raster.surface.height=0;}}
            this.#texts.set(key,line);if(this.#texts.size>512){const [first,old]=this.#texts.entries().next().value;if(old)this.#gl.deleteTexture(old.texture);this.#texts.delete(first);}
        }
        return line;
    }
    // A picture's packets, checked against what this backend draws, the way the render system checks a frame's.
    #build(d){
        const raw=d.build(),packets=raw.map(description=>{const p=normalizePacket(description,{});if(p.type==='picture')throw new Error('A picture cannot hold a picture');for(const need of requirements(p,this.#descriptor))if(!WEBGL_CAPABILITIES.includes(need))throw new Error(`Renderer capability unavailable: ${need}`);return p;});
        if(pendingPaints.has(raw))pendingPaints.set(packets,pendingPaints.get(raw));
        return packets;
    }
    #picture(d,m,context,clips,opacity,blend,phase){
        const p=d.picture,[bx,by,bw,bh]=p.bounds,local=multiply(m,p.matrix),wanted=this.#densities.find(x=>x>=scaleOf(local)-1e-9),density=pictureDensity(this.#densities,scaleOf(local),p.max_density??null),capped=density!==wanted,[rx,ry,rw,rh]=p.source??p.bounds;
        const vector=packets=>{   // drawn shape by shape, kept inside the picture's bounds (or its source), the way Canvas draws a picture it does not keep
            if(d.prepare)return;
            this.#pictures.fallbacks++;phase?.('rendering.backend.vector');
            packets??=this.#build(d);
            const box={entry:null,g:{type:'path',commands:[['rect',rx,ry,rw,rh]],fill_rule:'nonzero'},matrix:local,rule:'nonzero'};
            const inner={view:local,sx:1,sy:1,clips:[...clips,box],opacity,blend};this.#packets(packets,inner);
        };
        if(density===undefined||this.#vectorPictures.has(p.key))return vector();
        const id=`${p.key}@${density}`;let entry=this.#pictures.find(id,p.key,capped?undefined:this.#densities[this.#densities.indexOf(density)+1],!d.prepare);
        if(!entry){
            const W=Math.ceil(bw*density),H=Math.ceil(bh*density),bytes=W*H*4;
            if(d.prepare&&!this.#pictures.canPrepare(bytes))return;
            phase?.('rendering.backend.build');
            const packets=this.#build(d);
            if(!(context.layered||p.layered)&&packets.some(packet=>packet.blend!=='normal')){this.#vectorPictures.add(p.key);return vector(packets);}   // its blends need what is under it
            if(W>this.#maxTexture||H>this.#maxTexture||!this.#pictures.reserve(bytes,!!context.layered,!d.prepare))return vector(packets);
            const back=this.#bound,target=this.#target(W,H);
            try{const inner={view:[W/bw,0,0,H/bh,-bx*W/bw,-by*H/bh],sx:1,sy:1,clips:[],opacity:1,blend:null,layered:true};this.#bind(target);this.#packets(packets,inner);this.#resolve(target);}
            catch(error){this.#freeTarget(target);throw error;}
            finally{this.#bind(back);}
            // An immutable picture only needs the resolved texture after painting.
            const texture=target.texture;target.texture=null;this.#freeTarget(target);
            entry=this.#pictures.keep(id,texture,bytes,!!context.layered,!d.prepare,packets,p.temporary);
            phase?.('rendering.backend.pictures');
        }
        if(d.prepare)return;
        const x0=Math.max(rx,bx),y0=Math.max(ry,by),x1=Math.min(rx+rw,bx+bw),y1=Math.min(ry+rh,by+bh);if(!(x1>x0&&y1>y0))return;
        if(clips.length)this.#clip(clips);
        const laid=blend??d.blend;this.#blend(laid);this.#rows(local);this.#direct(clips.length>0);this.#lay(laid,local,quad(x0,y0,x1,y1),()=>this.#texturePaint(entry.image,[1/bw,-1/bh,-bx/bw,1+by/bh],opacity));
        if(clips.length)this.#clearStencil();
    }
    // Pictures can recurse and effects change the target. Finish the current
    // run before either, and never carry stencil state out of this pass.
    #packets(packets,context,phase=null){
        const run=[];
        let bytes=0;
        for(const d of packets){
            phase?.('rendering.backend.transforms');
            const base=d.space==='world'?scaled(context.view,context.sx,context.sy):[context.sx,0,0,context.sy,0,0],m=multiply(base,d.transform);
            const clips=context.clips.length||d.clips.length?[...context.clips,...d.clips.map(clip=>({...this.#geometry(clip.geometry_id,clip.geometry),matrix:multiply(m,clip.transform),rule:clip.rule}))]:context.clips;
            const opacity=d.opacity*context.opacity,blend=context.blend&&d.blend==='normal'?context.blend:d.blend;
            const material=d.material_id?this.#resources.get(d.material_id).descriptor.material:d.material;
            if(WIPES.has(blend)&&!d.prepare&&!this.#fills(d,m)){
                this.#flush(run,phase);bytes=0;phase?.('rendering.backend.composite');
                // a fill and an outline are two drawings, so each clears what lies outside it, as on Canvas
                const both=material&&material.fill!==null&&material.stroke!==null&&material.stroke_width>0,parts=both?[{...material,stroke:null},{...material,fill:null}]:[material];
                for(const part of parts)this.#isolate(()=>this.#one(d,m,part,context,[],opacity,'normal',phase),surface=>{
                    if(clips.length)this.#clip(clips);
                    try{this.#layIsolated(surface,blend,clips.length>0);}finally{if(clips.length)this.#clearStencil();}
                });
                continue;
            }
            if(d.type==='shape'&&!material.blur&&!material.shadow){
                phase?.('rendering.backend.shapes');
                const {entry,g}=this.#geometry(d.geometry_id,d.geometry),mesh=this.#mesh(entry,g,m,material);
                bytes+=mesh.bytes??Infinity;
                if(clips.length)phase?.('rendering.backend.clipping');
                for(const clip of clips){
                    clip.triangles??=this.#mesh(clip.entry,clip.g,clip.matrix).fill;
                    bytes+=clip.triangles.byteLength;
                }
                run.push({mesh,rule:g.fill_rule,m,material,clips,opacity,blend});
                if(bytes>=STREAM_FLOATS*4){this.#flush(run,phase);bytes=0;}
                continue;
            }
            this.#flush(run,phase);bytes=0;
            this.#one(d,m,material,context,clips,opacity,blend,phase);
        }
        this.#flush(run,phase);
    }
    // One packet drawn by itself.
    #one(d,m,material,context,clips,opacity,blend,phase){
        if(d.type==='picture'){
            phase?.('rendering.backend.pictures');
            this.#picture(d,m,context,clips,opacity,blend,phase);
        }else if(material.blur||material.shadow){
            phase?.('rendering.backend.soft');
            this.#soft(d,m,material,clips,opacity,blend,context);
        }else this.#plain(d,m,material,clips,opacity,blend,phase);
    }
    #plain(d,m,material,clips,opacity,blend,phase=null){
        if(clips.length)phase?.('rendering.backend.clipping');
        const clipped=clips.length>0;if(clipped)this.#clip(clips);
        try{
            phase?.('rendering.backend.styles');
            this.#blend(blend);
            phase?.(d.type==='shape'?'rendering.backend.shapes':d.type==='sprite'?'rendering.backend.sprites':'rendering.backend.text');
            if(d.type==='shape'){
                const {entry,g}=this.#geometry(d.geometry_id,d.geometry);
                this.#shape(this.#mesh(entry,g,m,material),g.fill_rule,m,material,clipped,opacity,blend,phase);
            }
            else if(d.type==='sprite')this.#sprite(d,m,clipped,opacity,blend);
            else this.#text(d,m,material,clipped,opacity,blend);
        }finally{if(clipped){phase?.('rendering.backend.clipping');this.#clearStencil();}}
    }
    // Where a packet draws on the bound surface: [left, top, right, bottom] in its pixels, or null.
    #extent(d,m,material){
        let local;
        if(d.type==='shape'){
            const {entry,g}=this.#geometry(d.geometry_id,d.geometry),pad=material.stroke!==null&&material.stroke_width>0?material.stroke_width*(material.line_join==='miter'?5:1):0;let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
            for(const path of this.#flatten(entry,g,m))for(let i=0;i<path.points.length;i+=2){const x=path.points[i],y=path.points[i+1];if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;}
            if(!(l<=r))return null;local=[l-pad,t-pad,r+pad,b+pad];
        }else if(d.type==='sprite'){const [w,h]=d.size,x0=-w*d.origin[0],y0=-h*d.origin[1];local=[x0,y0,x0+w,y0+h];}
        else{const line=this.#textLine(d,m,material);if(!line)return null;local=[line.x,line.y,line.x+line.width,line.y+line.height];}
        let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
        for(const [x,y] of [[local[0],local[1]],[local[2],local[1]],[local[0],local[3]],[local[2],local[3]]]){const px=m[0]*x+m[2]*y+m[4],py=m[1]*x+m[3]*y+m[5];if(px<l)l=px;if(px>r)r=px;if(py<t)t=py;if(py>b)b=py;}
        return [l,t,r,b];
    }
    /**
     * A blurred or shadowed packet: drawn sharp on a scratch surface around it (smaller when the blur is wide),
     * blurred there one direction at a time, then laid on the surface under the packet's clips and blend: the
     * shadow in its colour at its offset first, then the packet itself, blurred or sharp. Blurs are Canvas's: a
     * blur's spread, a shadow's `blur` twice it, both in pass units. A directional blur spreads `along` its
     * angle (in the packet's own frame) and `across` it; the shadow is cast from the blurred packet.
     */
    #soft(d,m,material,clips,opacity,blend,context){
        const back=this.#bound,k=Math.max(context.sx,context.sy),shadow=material.shadow,box=this.#extent(d,m,material);
        const [along,across]=material.blur?material.blur_spread.map(v=>v*k):[0,0],cast=shadow?shadow.blur*k/2:0,sigma=Math.max(along,across,Math.hypot(cast,Math.max(along,across))),pad=Math.ceil(3*sigma)+2;
        const ox=shadow?shadow.offset[0]*context.sx:0,oy=shadow?shadow.offset[1]*context.sy:0;
        if(box){
            const x0=Math.floor(Math.max(box[0]-pad,-pad-Math.abs(ox))),y0=Math.floor(Math.max(box[1]-pad,-pad-Math.abs(oy))),x1=Math.ceil(Math.min(box[2]+pad,back.width+pad+Math.abs(ox))),y1=Math.ceil(Math.min(box[3]+pad,back.height+pad+Math.abs(oy)));
            if(x1>x0&&y1>y0){
                const most=Math.min(this.#maxTexture,2048),s=Math.min(1,sigma>BLUR_SIGMA?BLUR_SIGMA/sigma:1,most/(x1-x0),most/(y1-y0)),w=Math.ceil((x1-x0)*s),h=Math.ceil((y1-y0)*s);
                const [a,,c,e]=this.#scratchFor(w,h);
                try{
                    this.#bind(a);this.#clearRegion(w,h);this.#plain(d,multiply([s,0,0,s,-x0*s,-y0*s],m),material,[],1,'normal');this.#resolve(a);
                    // the packet's own blur: along its angle and across it, or the same both ways
                    let content=a;
                    if(material.blur&&Math.max(along,across)*s>.05){
                        const t=material.blur_angle,dx=m[0]*Math.cos(t)+m[2]*Math.sin(t),dy=m[1]*Math.cos(t)+m[3]*Math.sin(t),l=Math.hypot(dx,dy)||1,dir=along===across?[1,0]:[dx/l,dy/l];
                        content=this.#blurred(a,c,w,h,[[dir,along*s],[[-dir[1],dir[0]],across*s]]);
                    }
                    const lay=(surface,mode,dx,dy)=>{
                        this.#bind(back);const clipped=clips.length>0;if(clipped)this.#clip(clips);
                        const at=[1/s,0,0,1/s,x0+dx,y0+dy];
                        try{this.#blend(blend);this.#rows(at);this.#direct(clipped);this.#lay(blend,at,quad(0,0,w,h),()=>{
                            this.#texturePaint(surface.texture,[1/surface.width,-1/surface.height,0,1],opacity);
                            if(mode===5){this.#gl.uniform1i(this.#uniforms.u_mode,5);this.#gl.uniform4fv(this.#uniforms.u_color,premultiplied(shadow.color,opacity));}});}
                        finally{if(clipped)this.#clearStencil();}
                    };
                    if(shadow&&premultiplied(shadow.color,1)[3]>0)lay(cast*s>.05?this.#blurred(content,e,w,h,[[[1,0],cast*s],[[0,1],cast*s]]):content,5,ox,oy);
                    if(content!==a){lay(content,4,0,0);return;}
                }finally{this.#bind(back);}
            }
        }
        if(!material.blur)this.#plain(d,m,material,clips,opacity,blend);
    }
    #clearRegion(w,h){const gl=this.#gl;gl.enable(gl.SCISSOR_TEST);gl.scissor(0,this.#bound.height-h,w,h);gl.colorMask(true,true,true,true);gl.stencilMask(0xff);gl.clearColor(0,0,0,0);gl.clearStencil(0);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);gl.disable(gl.SCISSOR_TEST);}
    // Four scratch surfaces at least w by h (sharp, between passes, blurred, shadow), grown in steps of 256 and kept.
    #scratchFor(w,h){
        const sc=this.#scratch;if(sc&&sc[0].width>=w&&sc[0].height>=h)return sc;
        const W=Math.ceil(Math.max(w,sc?.[0].width??0)/256)*256,H=Math.ceil(Math.max(h,sc?.[0].height??0)/256)*256;
        if(sc)for(const t of sc)this.#freeTarget(t);this.#scratch=null;this.#scratch=[0,1,2,3].map(()=>this.#target(W,H));return this.#scratch;
    }
    /**
     * The top-left w by h of `from` blurred into `into` by each [direction, sigma] in turn (pixels; a direction
     * on the surface, y down), through the second scratch surface between passes. Returns `into`.
     */
    #blurred(from,into,w,h,passes,between=this.#scratch[1],edge=0){
        const gl=this.#gl,u=this.#blurUniforms,steps=passes.filter(([,sigma])=>sigma>.05);if(!steps.length)steps.push(passes[0]);
        gl.useProgram(this.#blurProgram);
        try{
            gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE,gl.ZERO,gl.ONE,gl.ZERO);gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,this.#samplers.clamp);
            let source=from;
            steps.forEach(([dir,sigma],i)=>{
                const target=i===steps.length-1?into:(source===between?into:between);
                this.#bind(target);this.#clearRegion(w,h);this.#direct(false);
                const W=target.width,H=target.height;gl.uniform3f(u.u_row0,2/W,0,-1);gl.uniform3f(u.u_row1,0,-2/H,1);
                // the surface's rows run bottom-up, so a direction down the screen is up the texture
                gl.bindTexture(gl.TEXTURE_2D,source.texture);gl.uniform2f(u.u_size,source.width,source.height);gl.uniform2f(u.u_region,w,h);gl.uniform2f(u.u_dir,dir[0],-dir[1]);gl.uniform1f(u.u_sigma,Math.max(sigma,1e-3));gl.uniform1f(u.u_edge,edge);
                this.#draw(quad(0,0,w,h));this.#resolve(target);source=target;
            });
        }finally{gl.useProgram(this.#program);}
        return into;
    }
    // A target kept between frames, made again when the size changes; `full` ones are drawn into, the rest only written by effects.
    #sized(target,w,h,full){
        if(target&&target.width===w&&target.height===h)return target;if(target)this.#freeTarget(target);
        if(full)return this.#target(w,h);
        const gl=this.#gl,texture=this.#texture(w,h),fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);this.#bound=null;
        return {width:w,height:h,texture,resolve:fbo,fbo,color:null,stencil:null,flip:true};
    }
    /**
     * Each effect of `stack` over the whole of `source` (resolved), between it and a spare surface, the last
     * into `final` when given. `sx` is device pixels per pass unit. Returns the surface holding the result.
     */
    #effects(source,stack,sx,final,phase){
        const gl=this.#gl,u=this.#postUniforms,W=source.width,H=source.height;let current=source;
        if(!this.#grain)this.#grain=this.#texture(GRAIN_SIZE,GRAIN_SIZE,{pixels:grainPixels()});
        try{
            stack.forEach((e,i)=>{
                phase?.(stack===PASS_THROUGH?'rendering.backend.composite':'rendering.backend.effect_'+e.type);
                const glows=GLOWS.includes(e.type)||e.type==='halo'?this.#glowSpreads(current,e,sx):null,soft=e.type==='bokeh'?this.#bokehSum(current,e,sx):e.type==='blur'?this.#blurOf(current,e,sx):null;
                const into=i===stack.length-1&&final?final:current===source?(this.#spare=this.#sized(this.#spare,W,H,false)):source;
                if(e.type==='reflection'){this.#reflect(current,into,e,sx);current=into;return;}
                this.#postOver(into===this.#main?null:into.resolve,W,H);
                gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.#grain);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,current.texture);
                if(soft){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,soft.texture);gl.bindSampler(2,this.#samplers.clamp);gl.activeTexture(gl.TEXTURE0);gl.uniform1i(u.u_type,13);gl.uniform4f(u.u_b,e.clear,e.feather,e.band?1:0,0);}
                else if(e.type==='motion_blur'){const n=smearSteps(e.length*sx,e.angle).length;gl.bindSampler(0,this.#samplers.clamp);gl.uniform1i(u.u_type,15);gl.uniform4f(u.u_a,Math.cos(e.angle)*e.length*sx,-Math.sin(e.angle)*e.length*sx,n,0);gl.uniform4f(u.u_b,e.clear,e.feather,0,0);}
                else if(e.type==='aberration'){gl.bindSampler(0,this.#samplers.clamp);gl.uniform1i(u.u_type,16);gl.uniform4f(u.u_a,e.amount*sx/(Math.hypot(W,H)/2),0,0,0);}
                else if(e.type==='shadows'){const c=readColor(e.color);gl.uniform1i(u.u_type,17);gl.uniform4f(u.u_a,e.lift,e.crush,e.amount,0);gl.uniform4f(u.u_b,...c);}
                else if(e.type==='grade')this.#gradeUniforms(e,0,1);
                else if(e.type==='rolloff'){const c=readColor(e.color);gl.uniform1i(u.u_type,12);gl.uniform4f(u.u_a,e.lift,e.core,0,0);gl.uniform4f(u.u_b,...c);}
                else if(e.type==='vignette'){const reach=Math.hypot(W,H)/2,c=readColor(e.color);gl.uniform1i(u.u_type,1);gl.uniform4f(u.u_a,e.radius*reach,(e.radius+e.softness)*reach,e.strength,0);gl.uniform4f(u.u_b,...c);}
                else if(e.type==='grain'){const [ox,oy]=grainOffset(this.#frames,e.animated);gl.uniform1i(u.u_type,2);gl.uniform4f(u.u_a,e.amount,e.size*sx,ox,oy);}
                else{
                    const weights=[0,0,0,0];glows.forEach(([target,weight],k)=>{weights[k]=weight;gl.activeTexture(gl.TEXTURE2+k);gl.bindTexture(gl.TEXTURE_2D,target.texture);gl.bindSampler(2+k,this.#samplers.clamp);});
                    for(let k=glows.length;k<4;k++){gl.activeTexture(gl.TEXTURE2+k);gl.bindTexture(gl.TEXTURE_2D,this.#grain);}
                    gl.activeTexture(gl.TEXTURE0);gl.uniform1i(u.u_type,e.type==='halo'?10:5);gl.uniform1f(u.u_curve,e.soft?1:0);gl.uniform4f(u.u_a,...weights);
                }
                this.#draw(quad(0,0,W,H));current=into;
                // a glow surface left bound would be a loop when the next light effect draws into it
                if(glows||soft){for(let k=2;k<6;k++){gl.activeTexture(gl.TEXTURE0+k);gl.bindTexture(gl.TEXTURE_2D,null);}gl.activeTexture(gl.TEXTURE0);}
            });
        }finally{for(let k=2;k<6;k++)gl.bindSampler(k,null);gl.activeTexture(gl.TEXTURE0);gl.enable(gl.STENCIL_TEST);gl.useProgram(this.#program);this.#bound=null;}
        return current;
    }
    #gradeUniforms(e,type,mask){const gl=this.#gl,u=this.#postUniforms,t=readColor(e.tint),h=readColor(e.hue);gl.uniform1i(u.u_type,type);gl.uniform4f(u.u_a,2**e.exposure,e.contrast,e.saturation,e.tint_amount*t[3]);gl.uniform4f(u.u_b,t[0],t[1],t[2],mask);gl.uniform4f(u.u_c,h[0],h[1],h[2],e.hue_amount*h[3]);gl.uniform1f(u.u_curve,e.curve);}
    /**
     * A layer pass's grade: `into` (resolved) graded onto a spare surface as deeply as `layer` covers (its alpha ×
     * `opacity`), and copied back into `into`, as canvas.mjs does it.
     */
    #gradeUnder(into,layer,grade,opacity){
        const gl=this.#gl,W=into.width,H=into.height,graded=this.#graded=this.#sized(this.#graded,W,H,false);
        try{
            this.#postOver(graded.resolve,W,H);
            gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,layer.texture);gl.bindSampler(2,this.#samplers.clamp);
            gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,into.texture);gl.bindSampler(0,this.#samplers.clamp);
            this.#gradeUniforms(grade,11,opacity);this.#draw(quad(0,0,W,H));
            gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindSampler(2,null);gl.activeTexture(gl.TEXTURE0);
        }finally{gl.enable(gl.STENCIL_TEST);gl.useProgram(this.#program);this.#bound=null;}
        // laid back in place of what was there (the grade already holds it where the layer does not cover)
        this.#bind(into);this.#direct(false);gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE,gl.ZERO,gl.ONE,gl.ZERO);this.#rows(IDENTITY);
        this.#texturePaint(graded.texture,[1/W,-1/H,0,1],1);this.#draw(quad(0,0,W,H));this.#resolve(into);
    }
    // A reflection (REFLECT_FRAGMENT) of `source` into `into`, its targets read by id.
    #reflect(source,into,e,sx){
        const gl=this.#gl,u=this.#reflectUniforms,W=source.width,H=source.height,m=this.#view.world_to_screen,texture=id=>id===null?this.#grain:this.#resources.get(id).texture;
        const up=[-m[2]*sx,m[3]*sx],per=Math.hypot(up[0],up[1])||1;
        gl.useProgram(this.#reflectProgram);gl.bindFramebuffer(gl.FRAMEBUFFER,into===this.#main?null:into.resolve);gl.viewport(0,0,W,H);this.#bound=null;
        gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE,gl.ZERO,gl.ONE,gl.ZERO);gl.disable(gl.STENCIL_TEST);
        gl.uniform3f(u.u_row0,2/W,0,-1);gl.uniform3f(u.u_row1,0,-2/H,1);gl.uniform2f(u.u_size,W,H);gl.uniform2f(u.u_dir,up[0]/per,up[1]/per);
        const [x,y]=this.#view.position,cx=(m[0]*x+m[2]*y+m[4])*sx,cy=(m[1]*x+m[3]*y+m[5])*sx;gl.uniform2f(u.u_c,cx,H-cy);gl.uniform2f(u.u_k,e.eye,e.lean);
        gl.uniform4f(u.u_a,e.strength,e.fall,per,e.reach);gl.uniform4f(u.u_b,e.ripple*sx,e.ripple_scale/sx,e.time,e.hmax);gl.uniform1i(u.u_steps,e.steps);gl.uniform1i(u.u_planes,e.plane===null?0:1);
        [source.texture,texture(e.height),texture(e.mask),e.probe===null?null:texture(e.probe),e.plane===null?null:texture(e.plane)].forEach((t,k)=>{gl.activeTexture(gl.TEXTURE0+k);gl.bindTexture(gl.TEXTURE_2D,t);gl.bindSampler(k,this.#samplers.clamp);});
        this.#draw(quad(0,0,W,H));
        for(let k=1;k<5;k++){gl.activeTexture(gl.TEXTURE0+k);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindSampler(k,null);}gl.activeTexture(gl.TEXTURE0);
    }
    // The effect program drawing over the whole of a w by h framebuffer (null: the screen), replacing it.
    #postOver(fbo,w,h){
        const gl=this.#gl,u=this.#postUniforms;gl.useProgram(this.#postProgram);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,w,h);this.#bound=null;
        gl.blendEquation(gl.FUNC_ADD);gl.blendFuncSeparate(gl.ONE,gl.ZERO,gl.ONE,gl.ZERO);gl.disable(gl.STENCIL_TEST);
        gl.uniform3f(u.u_row0,2/w,0,-1);gl.uniform3f(u.u_row1,0,-2/h,1);gl.uniform2f(u.u_size,w,h);
    }
    // `kept` (w by h) halved `soft` times and blurred by `sigma` there, small, its edges repeated as canvas.mjs pads them.
    #softened(kept,w,h,soft,sigma){
        const gl=this.#gl,u=this.#postUniforms,more=glowSizes(w,h,soft);gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,this.#samplers.clamp);
        for(let i=1;i<=soft;i++){const t=this.#glowTarget(`bokeh_rest${i}`,...more[i]);this.#postOver(t.resolve,...more[i]);gl.bindTexture(gl.TEXTURE_2D,kept.texture);gl.uniform1i(u.u_type,4);gl.uniform4f(u.u_a,1,0,0,0);this.#draw(quad(0,0,...more[i]));kept=t;}
        const [bw,bh]=more[soft],base=this.#glowTarget('bokeh_base',bw,bh);this.#blurred(kept,base,bw,bh,[[[1,0],sigma],[[0,1],sigma]],this.#glowTarget('bokeh_between',bw,bh),0);return base;
    }
    #blurOf(source,e,sx){const plan=blurPlan(e.radius*sx);return this.#softened(source,source.width,source.height,plan.soft,plan.sigma);}
    /** Bokeh's result at its level's size (bokehPlan), made as canvas.mjs makes it; laid over the whole surface after. */
    #bokehSum(source,e,sx){
        const gl=this.#gl,u=this.#postUniforms,plan=bokehPlan(e,sx),sizes=glowSizes(source.width,source.height,plan.level),[w,h]=sizes[plan.level];
        const step=(into,texture,type,a,b=[0,0],[tw,th]=[w,h])=>{this.#postOver(into.resolve,tw,th);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(u.u_type,type);gl.uniform4f(u.u_a,...a);gl.uniform4f(u.u_b,b[0],b[1],0,0);this.#draw(quad(0,0,tw,th));};
        gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,this.#samplers.clamp);let from=source,lit=null;
        for(let l=1;l<=plan.level;l++){
            const size=sizes[l],t=this.#glowTarget(`level${l}`,...size),b=this.#glowTarget(`bokeh_bright${l}`,...size);step(t,from.texture,4,[1,0,0,0],[0,0],size);
            if(l===1)step(b,source.texture,3,[plan.threshold,0,0,0],[0,0],size);else step(b,lit.texture,4,[1,0,0,0],[0,0],size);
            from=t;lit=b;
        }
        const rest=this.#glowTarget('bokeh_rest',w,h);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,lit.texture);gl.activeTexture(gl.TEXTURE0);step(rest,from.texture,8,[1-plan.threshold,0,0,0]);
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
        const base=this.#softened(rest,w,h,plan.soft,plan.sigma);
        // the lights grown along each side; gl_FragCoord runs bottom-up, so a move down the screen is -y
        const grown=(steps,name)=>{const a=this.#glowTarget(name+'a',w,h),b=this.#glowTarget(name+'b',w,h);let disc=lit;for(const [dx,dy] of steps){const out=disc===a?b:a;step(out,disc.texture,6,[0,0,0,0],[dx,-dy]);disc=out;}return disc;};
        if(e.vary>0){const t=this.#glowTarget('bokeh_varied',w,h);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.#grain);gl.activeTexture(gl.TEXTURE0);step(t,lit.texture,14,[e.vary,plan.patch,0,0]);lit=t;}
        const disc=grown(plan.steps,'bokeh_');let ring=null;
        if(plan.inner){   // each disc's rim: the disc less a smaller one
            const inner=grown(plan.inner.steps,'bokeh_inner_'),outer=this.#glowTarget('bokeh_outer',w,h),cut=this.#glowTarget('bokeh_cut',w,h);ring=this.#glowTarget('bokeh_ring',w,h);
            step(outer,disc.texture,7,[1,0,0,0],[plan.centre[0],-plan.centre[1]]);step(cut,inner.texture,7,[1,0,0,0],[plan.inner.centre[0],-plan.inner.centre[1]]);
            gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,cut.texture);gl.activeTexture(gl.TEXTURE0);step(ring,outer.texture,8,[1,0,0,0]);
            gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
        }
        const sum=this.#glowTarget('bokeh_sum',w,h);step(sum,base.texture,4,[1,0,0,0]);
        gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE);gl.bindTexture(gl.TEXTURE_2D,disc.texture);gl.uniform1i(u.u_type,7);gl.uniform4f(u.u_a,plan.highlights,0,0,0);gl.uniform4f(u.u_b,plan.centre[0],-plan.centre[1],0,0);this.#draw(quad(0,0,w,h));
        if(ring){gl.bindTexture(gl.TEXTURE_2D,ring.texture);gl.uniform1i(u.u_type,4);gl.uniform4f(u.u_a,e.rim,0,0,0);this.#draw(quad(0,0,w,h));}
        return sum;
    }
    #glowTarget(key,w,h){const t=this.#sized(this.#glows.get(key),w,h,false);this.#glows.set(key,t);return t;}
    /** A light effect's spreads of `source` (glowPlan), each [surface, weight × strength], as canvas.mjs makes them. */
    #glowSpreads(source,e,sx){
        const gl=this.#gl,u=this.#postUniforms,plan=glowPlan(e,sx),sizes=glowSizes(source.width,source.height,plan.levels),levels=[source],[r,g,b]=readColor(plan.color);
        gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,this.#samplers.clamp);
        for(let l=1;l<=plan.levels;l++){
            const [w,h]=sizes[l],t=this.#glowTarget(`level${l}`,w,h);this.#postOver(t.resolve,w,h);gl.bindTexture(gl.TEXTURE_2D,levels[l-1].texture);
            if(l===1&&e.type==='halo'){const c=readColor(plan.color);gl.uniform1i(u.u_type,9);gl.uniform4f(u.u_b,c[0]*c[3],c[1]*c[3],c[2]*c[3],c[3]);}
            else if(l===1){gl.uniform1i(u.u_type,3);gl.uniform4f(u.u_a,plan.threshold,r<1||g<1||b<1?1:0,0,0);gl.uniform4f(u.u_b,r,g,b,1);}else{gl.uniform1i(u.u_type,4);gl.uniform4f(u.u_a,1,0,0,0);}
            this.#draw(quad(0,0,w,h));levels.push(t);
        }
        const spreads=plan.spreads.map((sp,i)=>{
            const [w,h]=sizes[sp.level],out=this.#glowTarget(`spread${i}`,w,h),between=this.#glowTarget(`between${sp.level}`,w,h);
            this.#blurred(levels[sp.level],out,w,h,sp.dir?[[sp.dir,sp.sigma]]:[[[1,0],sp.sigma],[[0,1],sp.sigma]],between,1);
            return [out,sp.weight*plan.strength];
        });
        // summed at the largest spread's size, added up and clamped as Canvas's lighter is
        const [sw,sh]=sizes[plan.sum],sum=this.#glowTarget('sum',sw,sh);this.#postOver(sum.resolve,sw,sh);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE);gl.uniform1i(u.u_type,4);gl.activeTexture(gl.TEXTURE0);gl.bindSampler(0,this.#samplers.clamp);
        for(const [out,weight] of spreads){gl.bindTexture(gl.TEXTURE_2D,out.texture);gl.uniform4f(u.u_a,weight,0,0,0);this.#draw(quad(0,0,sw,sh));}
        return [[sum,1]];
    }
    #clear(color){if(color!==false)this.#bound.open=readColor(color)[3]<1;const gl=this.#gl,[r,g,b,a]=color===false?[0,0,0,0]:premultiplied(color);gl.colorMask(true,true,true,true);gl.stencilMask(0xff);gl.clearColor(r,g,b,a);gl.clearStencil(0);gl.clear(color===false?gl.STENCIL_BUFFER_BIT:gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);}
    render(frame,phase=null){
        this.#pictures.beginFrame();
        phase?.('rendering.backend.setup');
        this.#live();if(frame.format_version!==1)throw new TypeError('Unsupported render frame version');
        // what the render system does not check per packet, checked before anything is drawn
        for(const {layer} of frame.passes)if(layer&&!WEBGL_CAPABILITIES.includes(`blend:${layer.blend}`))throw new Error(`Renderer capability unavailable: blend:${layer.blend}`);
        const gl=this.#gl;gl.useProgram(this.#program);gl.bindVertexArray(this.#vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.#buffer);this.#bound=null;
        this.#view=frame.view;
        // a layer's grade reads what is under it, so the frame is drawn off screen then (the screen cannot be read)
        const graded=frame.passes.some(p=>p.layer?.grade&&p.layer.into===null);
        const post=frame.effects?.length||graded?(this.#post=this.#sized(this.#post,this.#main.width,this.#main.height,true)):null;
        const find=id=>id===null?(post??this.#main):this.#resources.get(id).target;
        for(const pass of frame.passes){
            phase?.('rendering.backend.setup');
            const layer=pass.layer,into=layer?find(layer.into):null;let target;
            if(layer){
                const w=Math.max(1,Math.round(into.width*layer.scale)),h=Math.max(1,Math.round(into.height*layer.scale));
                if(this.#layer&&(this.#layer.width!==w||this.#layer.height!==h)){this.#freeTarget(this.#layer);this.#layer=null;}
                target=this.#layer??=this.#target(w,h);
            }else target=find(pass.target_id);
            this.#bind(target);this.#clear(layer&&pass.clear_color===false?'transparent':pass.clear_color);
            const context={view:frame.view.world_to_screen,sx:target.width/pass.viewport.width,sy:target.height/pass.viewport.height,clips:[],opacity:1,blend:null,layered:!!layer};
            this.#packets(pass.packets,context,phase);
            phase?.(null);
            if(layer||target!==this.#main)phase?.('rendering.backend.composite');
            if(target!==this.#main)this.#resolve(target);
            if(layer){
                const fx=layer.effects?.length?this.#effects(target,layer.effects,context.sx,null,phase):target;
                if(layer.effects?.length)phase?.('rendering.backend.composite');
                // a soft layer blurred in its own pixels, edges repeated, before it is stretched, by the sigma canvas.mjs's
                // #soften reaches in its half-pixel steps (softSteps)
                if(layer.soft>0)phase?.('rendering.backend.soften');
                const box=Math.sqrt(softSteps(layer.soft))/2;
                const done=layer.soft>0?this.#blurred(fx,this.#glowTarget('soft',fx.width,fx.height),fx.width,fx.height,[[[1,0],box],[[0,1],box]],this.#glowTarget('soft_between',fx.width,fx.height),0):fx;
                if(layer.soft>0)phase?.('rendering.backend.composite');
                this.#bind(into);this.#blend(layer.blend);this.#direct(false);this.#rows(IDENTITY);
                this.#lay(layer.blend,IDENTITY,quad(0,0,into.width,into.height),()=>this.#texturePaint(done.texture,[1/into.width,-1/into.height,0,1],layer.opacity));
                if(into!==this.#main)this.#resolve(into);
                if(layer.grade){
                    phase?.('rendering.backend.grade');
                    this.#gradeUnder(into,done,layer.grade,layer.opacity);
                }
            }
        }
        if(post)this.#effects(post,frame.effects?.length?frame.effects:PASS_THROUGH,this.#main.width/frame.view.width,this.#main,phase);
        this.#frames++;
        gl.bindSampler(0,null);
    }
    /** Pictures held and the bytes they use; for tests and tuning. */
    setPictureLimit(bytes=null){this.#pictures.setLimit(bytes);}
    setPicturePlace(place){this.#pictures.setPlace(place);}
    retirePictures(key){this.#pictures.retire(key);}
    getIdlePictureBytes(frames){return this.#pictures.idleBytes(frames);}
    get picture_statistics(){return this.#pictures.statistics;}
    get statistics(){const {pictures,bytes}=this.picture_statistics;return Object.freeze({pictures,picture_bytes:bytes,texts:this.#texts.size,ramps:this.#ramps.size,resources:this.#resources.size});}
    dispose(){
        if(this.#disposed)return;this.#disposed=true;this.#generation++;const gl=this.#gl;
        if(gl){
            for(const entry of this.#resources.values())this.#release(entry);for(const texture of this.#ramps.values())gl.deleteTexture(texture);
            for(const line of this.#texts.values())if(line)gl.deleteTexture(line.texture);for(const entry of this.#inlined.values())gl.deleteTexture(entry.texture);this.#inlined.clear();this.#pictures.release();if(this.#layer)this.#freeTarget(this.#layer);for(const t of [...this.#scratch??[],this.#post,this.#spare,this.#graded,this.#isolated,...this.#glows.values()])if(t)this.#freeTarget(t);if(this.#grain)gl.deleteTexture(this.#grain);gl.deleteProgram(this.#blurProgram);gl.deleteProgram(this.#postProgram);gl.deleteProgram(this.#reflectProgram);
            gl.deleteBuffer(this.#buffer);gl.deleteVertexArray(this.#vao);for(const {program} of [this.#plainPaint,this.#mixPaint])if(program)gl.deleteProgram(program);if(this.#backdropCopy)gl.deleteTexture(this.#backdropCopy.texture);for(const sampler of Object.values(this.#samplers??{}))gl.deleteSampler(sampler);
            gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
        this.#meshes.clear();this.#meshBytes=0;this.#stream=null;
        this.#resources.clear();this.#ramps.clear();this.#texts.clear();this.#vectorPictures.clear();this.#layer=null;this.#scratch=null;this.#post=null;this.#spare=null;this.#graded=null;this.#isolated=null;this.#backdropCopy=null;this.#grain=null;this.#glows.clear();this.#gl=null;this.#surface=null;this.#bound=null;
    }
}
