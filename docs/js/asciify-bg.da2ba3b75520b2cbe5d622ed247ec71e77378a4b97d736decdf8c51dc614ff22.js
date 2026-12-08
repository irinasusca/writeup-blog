var ei={none:3,flow:1,orb:2,drift:4,swell:5,caustics:6,contour:7,aurora:8,ripple:9,halo:10,interference:11,mesh:12,cascade:13,constellation:14},ua=e=>e?`
const float VSCALE=6.;
vec4 decodeFluid(vec4 t){return vec4((t.xy*2.-1.)*VSCALE,t.z,t.w);}
vec4 encodeFluid(vec4 v){return vec4(clamp(v.xy/VSCALE*.5+.5,0.,1.),clamp(v.z,0.,1.),1.);}`:`
vec4 decodeFluid(vec4 t){return t;}
vec4 encodeFluid(vec4 v){return vec4(v.xyz,1.);}`,ha=e=>`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSource, uFluid;
uniform vec2 uResolution, uCell;
uniform float uCount, uBlend;
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
uniform vec3 uRamp[6];
uniform float uRampCount;
// The gradient map: the tone run through the ramp's stops, evenly spaced, faintest first.
vec3 rampAt(float t){
  float x=clamp(t,0.,1.)*(uRampCount-1.);
  int i=int(min(floor(x),uRampCount-2.));
  vec3 a=uRamp[0],b=uRamp[1];
  for(int k=1;k<5;k++)if(k==i){a=uRamp[k];b=uRamp[k+1];}
  return mix(a,b,clamp(x-float(i),0.,1.));
}
uniform vec4 uSourceMap;
uniform int uScene;
uniform vec3 uInk, uHighlight;
uniform vec4 uBackground;
uniform float uBrightness, uContrast, uGamma, uInvert, uVignette, uSourceColor;
uniform float uRefraction, uGlow, uTime, uDrift, uFluidOn, uLod, uSaturation, uBackdrop, uShade, uHighlightAuto, uFluidMode;
uniform vec2 uFluidTexel;
uniform int uHoverMode;
uniform vec3 uLight;
uniform vec3 uTrail[12];
uniform float uLightRadius, uLightGain, uClock, uFlicker, uTrailAmount;
uniform sampler2D uTrailMap, uScope;
uniform float uScopeMode;
uniform vec2 uLevels;
uniform int uMark;
uniform float uScale, uClearFeather, uClearShape, uOrder;
// Text order by rows: each word's first glyph index and length, and how many words there are (0 reads the charset as one stream).
uniform vec2 uWords[8];
uniform float uWordCount;
uniform vec4 uClear;
uniform vec4 uPulse[4];
uniform sampler2D uTapMap;
uniform float uTapOn;
uniform sampler2D uClearMap;
uniform float uClearMapOn, uClearBend;
uniform vec2 uClearTexel;
layout(location=0) out vec4 outInk;
layout(location=1) out vec4 outUnder;
${ua(e)}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 generated(vec2 uv,float aspect){
  vec2 p=(uv-.5)*vec2(aspect,1.)*uScale;
  if(uScene==1){
    float t=uTime*.08;
    vec2 q=vec2(fbm(p*1.6+t),fbm(p*1.6-t+3.1));
    return vec3(smoothstep(.28,.86,fbm(p*1.8+q*1.6+vec2(t*.6,-t*.4))));
  }
  if(uScene==2){
    float r=.36,d=length(p),a=uTime*.25;
    vec3 l=normalize(vec3(cos(a)*.8,.55,sin(a)*.6+.6));
    if(d<r){
      vec3 n=normalize(vec3(p.x,-p.y,sqrt(r*r-d*d)));
      float diffuse=max(dot(n,l),0.),rim=pow(1.-n.z,2.5);
      float lon=atan(n.x,n.z)+uTime*.35,lat=asin(clamp(n.y,-1.,1.));
      float bands=.5+.25*sin(lat*14.)+.25*sin(lon*6.);
      return vec3(clamp(diffuse*.85+rim*.5+bands*.12,0.,1.));
    }
    return vec3(exp(-pow((d-r)*9.,2.))*.35);
  }
  if(uScene==4){
    // Drift: a few broad lobes that wander slowly. Built for halftone, where large soft shapes read best.
    float t=uTime*.045;
    vec2 q=p*1.15;
    vec2 w=vec2(fbm(q*.7+vec2(t,-t*.7)),fbm(q*.7+vec2(4.3-t*.8,t+1.7)));
    float n=fbm(q+w*1.3+vec2(t*.4,t*.25));
    return vec3(smoothstep(.36,.74,n));
  }
  if(uScene==5){
    // Swell: three crossing swells, the second bent by the first, so crests roll diagonally instead of pooling.
    float t=uTime;
    float s=sin((dot(p,vec2(.94,.33))/.95-t/9.)*6.2831853);
    float c=sin((dot(p,vec2(.6,-.8))/.58-t/13.)*6.2831853+s*.9);
    float k=sin((dot(p,vec2(-.29,.96))/.36+t/17.)*6.2831853);
    return vec3(smoothstep(.3,.9,.5+.5*(s*.5+c*.35+k*.15)));
  }
  // The kit's background scenes. Each starts a little way in, so a reduced-motion still is already composed.
  float t=uTime+40.,px=uCell.y/uResolution.y*uScale;
  if(uScene==6){
    // Caustics: light focused by a moving water surface. Two layers of warped sine waves drift against each other; each draws
    // smooth filaments along its zero line, about a character wide. Where they cross the light lifts a little, never to a blot.
    float tt=t*.12,a=0.,b=0.;
    for(int l=0;l<2;l++){
      float f=float(l),sc=5.4+f*2.4;
      vec2 q=(l==0?p:mat2(.8,-.6,.6,.8)*p)*sc;
      q+=vec2(sin(q.y*.45+tt*(1.+f*.3)),cos(q.x*.4-tt*(.8+f*.4)))*1.3;
      float v=sin(q.x+1.4*sin(q.y*.7+tt))+sin(q.y*1.1+1.2*sin(q.x*.8-tt*1.3))*.9;
      float wv=max(fwidth(v),1e-4);
      float line=(1.-smoothstep(.2,1.5,abs(v)/wv))*(l==0?.78:.62)+exp(-abs(v)/(wv*5.))*.16;
      if(l==0)a=line;else b=line;
    }
    float pulse=.85+.15*sin(tt*3.+p.x*1.7-p.y*1.1);
    float light=max(a,b)+.3*min(a,b);
    return vec3(clamp(light*light*pulse,0.,.78));
  }
  if(uScene==7){
    // Contour: a slow terrain read as survey lines about a character wide at any size; every fifth is an index line.
    float tt=t*.02;
    vec2 q=p*1.15+vec2(tt,-tt*.6);
    float h=noise(q)*.62+noise(q*2.07+3.1)*.27+noise(q*4.3-tt+7.)*.11;
    h+=.08*sin(tt*2.+p.x*.8);
    float k=h*13.,w=max(fwidth(k),1e-4),d=abs(fract(k+.5)-.5)/w;
    float major=mod(floor(k+.5),5.)<.5?1.:0.;
    return vec3((1.-smoothstep(.35,1.25-major*.25,d))*mix(.55,1.,major));
  }
  if(uScene==8){
    // Aurora: three curtains at different distances hang from the top. Far ones sit higher and dimmer; the nearest is tallest
    // and brightest. Each folds slowly and is brightest along its lower hem, fading upward. The rays are set per character
    // column, so the curtains read as vertical strokes at any stage size, from a small card to a phone.
    float tt=t*.05,a=0.,cw=uCell.x/uResolution.x;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n),near=f/2.;
      float x=p.x*(1.3-near*.4)+f*3.7;
      float hem=-.28+near*.3+.16*sin(x*1.3+tt*(.9+f*.25)+f*2.)+.045*sin(x*3.4-tt*1.5+f);
      float d=hem-p.y;
      float body=d>0.?exp(-d/(.14+near*.26))*(.45+.55*exp(-d/.03)):exp(-d*d/.0002);
      float fold=.5+.5*sin(x*2.1+tt*.9+f*1.7+.7*sin(x*.8-tt*.6));
      float ray=mix(hash(vec2(col,f*7.1)),noise(vec2(col*.18+f*9.,tt*.7+f)),.55);
      float layer=clamp(body*(.1+.9*fold*fold)*(.2+.8*ray)*(.4+near*.6)*4.2,0.,1.);
      a=1.-(1.-a)*(1.-layer);
    }
    return vec3(smoothstep(.12,.9,a));
  }
  if(uScene==9){
    // Ripple: still water. Drops land here and there, each a few rings that widen and fade; the pointer drops its own.
    float tone=0.,g=.72;
    vec2 q=p/g,id=floor(q);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j),h=vec2(hash(c),hash(c+7.3));
      float period=5.+h.x*5.,age=fract(t*.3/period*4.+h.y);
      vec2 at=(c+.2+.6*h)*g;
      float d=length(p-at),r=age*.62;
      float rings=max(0.,cos((d-r)*34.))*exp(-pow((d-r)/.11,2.));
      tone+=rings*pow(1.-age,1.8)*smoothstep(0.,.06,age)*(.7+.3*h.x);
    }
    return vec3(clamp(tone*1.25,0.,1.));
  }
  if(uScene==10){
    // Halo: a slow breathing corona that frames the content, its rays turning. The ring fits the stage: wide on a desktop
    // hero, tall on a phone, so the whole halo stays on screen; the middle stays empty for a headline.
    vec2 r=vec2(min(.46,aspect*.4),min(.34,.36/max(aspect,.01)*.5+.2));
    vec2 e=p/r;
    float d=length(e),a=atan(e.y,e.x),tt=t*.07,k=min(r.x,r.y);
    float breathe=1.+.04*sin(tt*3.1);
    float rays=.5+.5*noise(vec2(a*3.2+tt,tt*.5))*(.6+.4*noise(vec2(a*7.-tt*1.2,3.+tt*.4)));
    float s=(d-breathe)*k;
    float rim=exp(-pow(s/.03,2.));
    float corona=exp(-max(0.,s)/(.1+.08*rays))*smoothstep(-.04,.015,s)*rays*smoothstep(.36,.12,s);
    return vec3(clamp(rim*(.55+.45*rays)+corona*.85,0.,1.));
  }
  if(uScene==11){
    // Interference: two ring grids from slowly orbiting centres. Where they cross, broad moire bands open and close.
    float tt=t*.05;
    vec2 a=vec2(-.3+.12*sin(tt),.07*cos(tt*1.3)),b=vec2(.3+.1*cos(tt*.8),-.06*sin(tt*1.1));
    float f=6.2831853/max(px*4.6,.004);
    float m=cos(length(p-a)*f)+cos(length(p-b)*f);
    return vec3(smoothstep(.7,2.,m));
  }
  if(uScene==12){
    // Mesh: four soft lights on slow Lissajous paths, a gradient mesh written in characters.
    float tt=t*.07,m=0.;
    for(int n=0;n<4;n++){
      float f=float(n)*1.7;
      vec2 c=vec2(.66*sin(tt*(.7+f*.13)+f),.34*cos(tt*(.9-f*.07)+f*1.3));
      float s=.3+.07*sin(tt+f);
      m+=exp(-dot(p-c,p-c)/(s*s))*(.8-float(n)*.1);
    }
    return vec3(smoothstep(.06,1.1,m));
  }
  if(uScene==13){
    // Cascade: streaks fall in three depths. Far ones are frequent, faint, short and slow; near ones rare, long, bright and
    // quick. Each has a bright head and a tail that fades behind it, and a column can carry two streaks at once.
    float tone=0.,cw=uCell.x/uResolution.x,ch=uCell.y/uResolution.y;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n);
      for(int k=0;k<2;k++){
        float seed=f*13.1+float(k)*41.7,h=hash(vec2(col,seed));
        if(h<1.-(.5-f*.15))continue;
        float speed=(.045+f*.07)*(.75+.5*hash(vec2(col,seed+2.)));
        float tail=.12+f*.16,y=fract(t*speed+hash(vec2(col,seed+5.)))*(1.+tail*2.)-tail;
        float d=y-uv.y;
        if(d<0.||d>tail)continue;
        float head=d<ch*1.2?1.:0.;
        tone=max(tone,max(head*(.55+f*.22),pow(1.-d/tail,1.7)*(.28+f*.3)));
      }
    }
    return vec3(clamp(tone,0.,1.));
  }
  if(uScene==14){
    // Constellation: points wander in their own cells; neighbours close enough are linked by fine lines. Each point is a
    // bright core in a soft halo, so it reads at card size as well as full width.
    float g=.23,tt=t*.18;
    vec2 q=p/g,id=floor(q);
    vec2 pts[9];
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j);
      float h=hash(c),k=hash(c+3.7);
      pts[(j+1)*3+i+1]=c+.5+.36*vec2(sin(tt*(.6+h)+h*6.28),cos(tt*(.5+k)+k*6.28));
    }
    float line=0.,star=0.,lw=max(px/g,.02);
    for(int n=0;n<9;n++){
      vec2 e=q-pts[n];
      float d2=dot(e,e),tw=.8+.2*sin(tt*3.+float(n)*1.7);
      star=max(star,max(exp(-d2/(lw*lw*1.6)),.38*exp(-d2/(lw*lw*7.)))*tw);
      for(int m=n+1;m<9;m++){
        vec2 a=pts[n],ba=pts[m]-a;
        float len=length(ba);
        if(len>1.35)continue;
        float hh=clamp(dot(q-a,ba)/dot(ba,ba),0.,1.);
        float d=length(q-a-ba*hh);
        line=max(line,(1.-smoothstep(lw*.3,lw*.75,d))*smoothstep(1.35,.6,len)*.72);
      }
    }
    return vec3(clamp(max(line,star),0.,1.));
  }
  return vec3(0.);
}
// Hover scope: 1 where the pointer response may act. The map holds the source's soft subject coverage in alpha.
float hoverScope(vec2 uv){
  if(uScopeMode<.5||uScene!=0)return 1.;
  vec2 s=uv*uSourceMap.xy+uSourceMap.zw;
  float c=(s.x<0.||s.y<0.||s.x>1.||s.y>1.)?0.:texture(uScope,s).a;
  return uScopeMode<1.5?c:1.-c;
}
void main(){
  vec2 cell=floor(gl_FragCoord.xy);
  vec2 uv=(cell+.5)*uCell/uResolution;
  float aspect=uResolution.x/uResolution.y;
  float hs=hoverScope(uv);
  vec4 fluid=vec4(0.);
  // lift: signed tone change. The solver's flow brightens one side of each eddy and opens the other into gaps.
  float lift=0.,wake=0.,bend=1.,swirl=0.,speed=0.;
  if(uFluidOn>.5){
    vec4 raw=texture(uFluid,vec2(uv.x,1.-uv.y));
    if(uFluidMode>.5){
      vec2 v=raw.xy*uFluidTexel*vec2(aspect,1.)*hs;
      fluid=vec4(v,0.,1.);
      swirl=clamp(dot(v,vec2(.4,.65))*uGlow*.32,-.65,.65);
      speed=clamp(length(v)*uGlow*.055,0.,.38);
      bend=.4;
    } else {
      fluid=decodeFluid(raw);
      fluid.xyz*=hs;
      wake=clamp(fluid.z*uGlow,0.,1.);
      lift=wake*.55;
    }
  }
  vec2 drift=uDrift*.006*vec2(sin(uv.y*5.3+uTime*.6),cos(uv.x*4.1-uTime*.5));
  vec2 sampleAt=uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend+drift;
  float keep=0.;
  if(uClearMapOn>0.){
    // Text-shaped clear map: quiet right behind the content, and the field leans away from its edges so it flows round them.
    keep=texture(uClearMap,uv).r;
    vec2 t=uClearTexel*1.5;
    vec2 g=vec2(texture(uClearMap,uv+vec2(t.x,0.)).r-texture(uClearMap,uv-vec2(t.x,0.)).r,texture(uClearMap,uv+vec2(0.,t.y)).r-texture(uClearMap,uv-vec2(0.,t.y)).r);
    sampleAt+=g*vec2(1./aspect,1.)*uClearBend;
  }
  float spot=0.;
  if(uHoverMode==4||uHoverMode==5){
    vec2 d=(uv-uLight.xy)*vec2(aspect,1.);
    float q2=dot(d,d)/(uLightRadius*uLightRadius*2.2);
    // Loupe: flat-topped zoom with a soft rim. Reveal: a soft spot in the source's colours.
    if(uHoverMode==4) sampleAt-=(uv-uLight.xy)*exp(-q2*q2)*.45*uLight.z*min(1.,uLightGain*1.6)*hs;
    else spot=exp(-q2*1.6)*uLight.z*min(1.,uLightGain*1.6)*hs;
  }
  vec3 rgb,glow=vec3(0.);
  if(uScene==0){
    vec2 s=sampleAt*uSourceMap.xy+uSourceMap.zw;
    bool inside=!(s.x<0.||s.y<0.||s.x>1.||s.y>1.);
    rgb=inside?textureLod(uSource,s,uLod).rgb:vec3(0.);
    if(uBackdrop>0.){
      vec2 b=(uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend*.5)*uSourceMap.xy+uSourceMap.zw;
      glow=(b.x<0.||b.y<0.||b.x>1.||b.y>1.)?vec3(0.):textureLod(uSource,b,uLod+3.).rgb*uBackdrop;
    }
  } else rgb=generated(sampleAt,aspect);
  float tone=dot(rgb,vec3(.2126,.7152,.0722));
  tone=clamp((tone-uLevels.x)/max(uLevels.y-uLevels.x,.01),0.,1.);
  tone=clamp((tone-.5)*uContrast+.5+uBrightness,0.,1.);
  tone=pow(tone,1./uGamma);
  if(uInvert>.5)tone=1.-tone;
  float flick=0.,trailFold=0.;
  // Reveal: under the spot the characters take the source's own colour and a little more ink.
  if(spot>0.)lift=spot*.22;
  if(uHoverMode==2){
    // Lantern: a soft light and its fading tail lift the characters they pass. Nothing moves the image.
    vec2 ap=vec2(aspect,1.),d=(uv-uLight.xy)*ap;
    float r2=uLightRadius*uLightRadius,glowL=uLight.z*exp(-dot(d,d)/r2);
    for(int i=0;i<12;i++){vec2 e=(uv-uTrail[i].xy)*ap;glowL+=uTrail[i].z*exp(-dot(e,e)/(r2*.55));}
    glowL=min(glowL,1.)*hs;
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=glowL*uLightGain*(.7+.6*grain);
    wake=glowL*.4;
    // A few letters at the light's rim step up the ramp and back, as if being retyped.
    flick=uFlicker*step(.9,fract(grain*13.7+floor(uClock*7.+grain*5.)*.37))*glowL*(1.-glowL)*4.;
  }
  if(uHoverMode==3){
    // Trail: the studio's ink field, as a 16-bit density. Sparse marks fill in, dense marks open up.
    vec4 ink=texture(uTrailMap,uv);
    float density=(ink.r*65280.+ink.g*255.)/65535.*uTrailAmount;
    float t=clamp(density/.38,0.,1.);
    trailFold=t*t*(3.-2.*t)*hs;
  }
  if(uFluidMode>.5&&uHoverMode==1){
    // Dark ground: any motion lights the characters. Lit ground: the flow lights one side of each eddy and opens the other.
    // A little cell-to-cell grain keeps the lit area a shimmer of letters rather than a solid block.
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=mix(abs(swirl)*.5+speed,swirl+speed*.35,smoothstep(.12,.55,tone))*(.65+.7*grain);
    wake=clamp(lift*1.6,0.,1.);
  }
  tone=clamp(tone+lift,0.,1.);
  tone+=(1.-2.*tone)*trailFold;
  // Pulses: rings sent by the interface (field.pulse()), e.g. on a save or a notification.
  for(int i=0;i<4;i++){
    if(uPulse[i].w<=0.)continue;
    float dist=length((uv-uPulse[i].xy)*vec2(aspect,1.)),front=uPulse[i].z*.95;
    float ring=exp(-pow((dist-front)/.1,2.))*uPulse[i].w*exp(-uPulse[i].z*.85);
    tone=clamp(tone+ring*.85,0.,1.);
  }
  if(uTapOn>0.){
    // A surface tap: a signed lift (16 bits) and a glint, worked out on the CPU over the photo's own medium.
    vec4 tap=texture(uTapMap,uv);
    float lift=(tap.r*65280.+tap.g*255.)/65535.*2.-1.;
    tone=clamp(tone+(lift*1.25+tap.b)*uTapOn,0.,1.);
  }
  tone*=1.-uVignette*smoothstep(.35,1.05,length((uv-.5)*vec2(min(aspect,1.8),1.)*2.));
  if(uClearMapOn>0.)tone*=1.-uClearMapOn*smoothstep(0.,1.,keep);
  if(uClear.z>0.){
    // Clear zone: the field fades out around content so text above it stays readable.
    vec2 half_=uClear.zw*.5*vec2(aspect,1.),q=(uv-uClear.xy-uClear.zw*.5)*vec2(aspect,1.);
    float dz;
    if(uClearShape>.5){vec2 e=abs(q)-half_;dz=length(max(e,0.))+min(max(e.x,e.y),0.);}
    else dz=(length(q/max(half_,vec2(1e-4)))-1.)*min(half_.x,half_.y);
    tone*=smoothstep(0.,uClearFeather,dz);
  }
  // Blend: a shade between two characters takes the upper one in the share of cells a 4x4 Bayer pattern gives it.
  float level=tone*(uCount-1.),upper=fract(level)>=.5?1.:0.;
  if(uBlend>.5&&tone>.02&&tone<.98){
    ivec2 q=ivec2(mod(gl_FragCoord.xy,4.));
    upper=fract(level)>(BAYER[q.y*4+q.x]+.5)/16.?1.:0.;
  }
  float index=min(uCount-1.,floor(level)+upper+(flick>.5&&tone>.02?1.:0.));
  if(uOrder>1.5){
    // Scatter order: each cell keeps one character picked from the charset by a hash of its place, and the tone sets how
    // strongly it shows rather than which character it is, so a field of letters brightens and fades like a lit screen.
    index=tone>.008?1.+min(uCount-2.,floor(hash(cell*.731+vec2(19.17,3.71))*(uCount-1.))):0.;
  } else if(uOrder>.5){
    // Text order: the charset after its blank is read in sequence along each row, each row a few letters on, so words stay
    // legible. Every letter is there; the tone sets how strongly it shows, so the words fade out toward the field's quiet edges.
    float n=max(1.,uCount-1.);
    index=tone>.015?1.+mod(cell.x+cell.y*(floor(n*.38)+1.),n):0.;
    if(uWordCount>.5&&tone>.015){
      // One word a row, repeated with a space between, rows taking the words in turn and each a few letters along.
      int k=int(mod(cell.y,uWordCount));
      vec2 word=uWords[0];
      for(int i=1;i<8;i++)if(i==k)word=uWords[i];
      float at=mod(cell.x+cell.y*3.,word.y+1.);
      index=at<word.y?word.x+at:0.;
    }
  }
  vec3 hue=rgb/max(max(rgb.r,rgb.g),max(rgb.b,.03));
  hue=mix(vec3(dot(hue,vec3(.2126,.7152,.0722))),hue,uSaturation);
  vec3 base=uRampCount>1.5?rampAt(tone):uInk;
  vec3 ink=mix(base*mix(1.,.3+.7*tone,uRampCount>1.5?0.:uShade),clamp(hue*(.38+.62*tone),0.,1.),uSourceColor);
  // Scatter, text and inlay carry the tone in the ink's strength, which the pixel pass reads back as opacity or tile shade.
  if(uOrder>1.5||(uOrder>.5&&uMark==0)||uMark==17)ink=mix(uInk,hue,uSourceColor)*tone;
  vec3 lifted=uHighlightAuto>.5?ink/max(max(ink.r,ink.g),max(ink.b,.06)):uHighlight;
  ink=mix(ink,lifted,wake*.7);
  if(spot>0.)ink=mix(ink,clamp(rgb/max(max(rgb.r,rgb.g),max(rgb.b,.08))*(.45+.55*tone),0.,1.),spot);
  float underAlpha=max(uBackground.a,min(1.,max(glow.r,max(glow.g,glow.b))));
  vec3 under=min(uBackground.rgb*uBackground.a+glow,vec3(underAlpha));
  // Glyphs keep their atlas index, exact in 8 bits; the other marks keep the tone, and empty where the charset is blank.
  outInk=vec4(ink,uMark==0||uMark==17?index/255.:uMark==1?(tone>.003?tone:0.):index>0.?max(tone,1./255.):0.);
  outUnder=vec4(under,underAlpha);
}`,fa=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uAtlas, uCells, uUnder;
uniform vec2 uResolution, uCell, uPitch;
uniform float uColumns, uDotScale, uSourceColor;
uniform vec2 uDir;
uniform int uMark;
// Inlay accents: share of tiles, letter shuffle span, a seed that steps a few times a second, charset length.
uniform vec4 uInlay;
// Line marks: pitch in cell heights, weight, the share of cells that sparkle.
uniform vec4 uLine;
uniform vec4 uFade;
out vec4 outColor;
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
uniform vec3 uRamp[6];
uniform float uRampCount;
// The gradient map: the tone run through the ramp's stops, evenly spaced, faintest first.
vec3 rampAt(float t){
  float x=clamp(t,0.,1.)*(uRampCount-1.);
  int i=int(min(floor(x),uRampCount-2.));
  vec3 a=uRamp[0],b=uRamp[1];
  for(int k=1;k<5;k++)if(k==i){a=uRamp[k];b=uRamp[k+1];}
  return mix(a,b,clamp(x-float(i),0.,1.));
}
// The Studio's print defaults: roughness .35, seed 7, registration .2 and its coral second ink. The screen angle is uDir (-35deg).
const float ROUGH=.35,SEED=7.;
const vec3 SECOND=vec3(.925,.404,.322);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
// Coverage of a signed distance given in device pixels.
float cover(float d){return clamp(.5-d,0.,1.);}
float box(vec2 p,vec2 lo,vec2 hi){vec2 a=clamp(p-lo,0.,1.)*clamp(hi-p,0.,1.);return a.x*a.y;}
float disc(vec2 p,vec2 c,float r){return r>.05?cover(length(p-c)-r):0.;}
float ellipse(vec2 p,vec2 c,vec2 r,float a){vec2 d=p-c;d=vec2(cos(a)*d.x+sin(a)*d.y,-sin(a)*d.x+cos(a)*d.y);float k=length(d/r);return cover((k-1.)*min(r.x,r.y));}
// World-anchored parallel cuts across direction d: period and width in cell heights, so lines run on from cell to cell.
float cuts(vec2 w,vec2 d,float period,float width,float px){
  if(width<=0.)return 0.;
  float proj=dot(vec2(-d.y,d.x),w);
  return cover((abs(fract(proj/period+.5)-.5)*period-width*.5)*px);
}
// Lays an ink over what is already down, multiplying where they overlap, as transparent inks do on paper.
void lay(inout vec3 rgb,inout float a,vec3 c,float k){
  float next=a+k*(1.-a);
  rgb=next>0.?(rgb*a*(1.-k)+mix(c,rgb*c,a)*k)/next:c;
  a=next;
}
void main(){
  vec2 DIR=uDir;
  vec2 frag=vec2(gl_FragCoord.x,uResolution.y-gl_FragCoord.y);
  // The pitch is the atlas cell, or a fractional one under cellFit 'fill', where each glyph sits centred in its stretched cell.
  vec2 cell=floor(frag/uPitch);
  vec4 ink=texelFetch(uCells,ivec2(cell),0),under=texelFetch(uUnder,ivec2(cell),0);
  vec2 local=frag-cell*uPitch;
  float coverage;
  vec3 rgb=ink.rgb;
  // Scatter and inlay: the cell's strength, read back from its ink, and the ink itself at full strength.
  float strength=1.;
  if(uFade.w>.5){
    float top=max(rgb.r,max(rgb.g,rgb.b));
    strength=uSourceColor>.5?top:clamp(top/max(max(uFade.r,max(uFade.g,uFade.b)),.004),0.,1.);
    rgb=uSourceColor>.5?rgb/max(top,.004):uFade.rgb;
  }
  if(uMark==0||uMark==17){
    float index=floor(ink.a*255.+.5);
    // Inlay shuffle: every tiled cell takes a letter from the upper charset, traded for a neighbour a few times a second, so a
    // tiled body flickers through its letters rather than banding by tone; the tile's shade still carries the tone.
    float hs=hash(cell*.917+uInlay.z*1.37);
    if(uMark==17&&uInlay.y>0.&&index>0.&&(index>=uInlay.w*.62||strength>=.2))index=clamp(max(index,ceil(uInlay.w*.62)+1.)+floor((hs-.5)*(2.*uInlay.y+1.)),ceil(uInlay.w*.62),uInlay.w-1.);
    ivec2 tile=ivec2(int(mod(index,uColumns)),int(floor(index/uColumns)));
    vec2 texel=floor(local-floor((uPitch-uCell)*.5));
    coverage=all(greaterThanEqual(texel,vec2(0.)))&&all(lessThan(texel,uCell))?texelFetch(uAtlas,tile*ivec2(uCell)+ivec2(texel),0).a:0.;
    if(uMark==17){
      // Inlay: a gapped tile in the ink, lighter the denser the cell, with its character set into it in a darker shade. Faint
      // cells keep only the character, so a shape's edge frays into specks; empty cells show a hairline grid.
      vec2 p=local+.5;
      float gap=max(1.,floor(min(uPitch.x,uPitch.y)*.08+.5));
      float plate=index>0.?smoothstep(.2,.32,strength)*box(p,vec2(0.),uPitch-gap):0.;
      // Tile and letter are the ink at two strengths over whatever ground lies below, so the inlay reads on light and dark pages:
      // the tile strengthens with the tone and the letter is cut back toward the ground.
      float face=(.18+.8*smoothstep(.05,.8,strength))*plate;
      // With shuffle on, tiles also vary a little in shade, as worn inlay does.
      if(uInlay.y>0.)face*=.8+.34*hs;
      float speck=coverage*min(1.,strength*6.)*(1.-plate);
      float grid=index>0.?0.:(1.-box(p,vec2(0.),uPitch-1.))*.035;
      float a=mix(face,face*.22,coverage*plate)+speck;
      // Accents: a few lit tiles carry a coloured letter, a tinted tile or a white glint, picked afresh with the seed.
      float ha=hash(cell*1.31+uInlay.z*.71+vec2(7.3,1.9));
      if(plate>0.&&ha<uInlay.x){
        float pick=hash(cell+uInlay.z*2.11+vec2(3.1,8.7));
        vec3 hue=pick<.16?vec3(.86,.27,.27):pick<.3?vec3(.92,.55,.2):pick<.42?vec3(.9,.78,.25):pick<.58?vec3(.35,.72,.38):pick<.72?vec3(.3,.72,.8):pick<.84?vec3(.32,.42,.92):vec3(.66,.42,.86);
        float kind=ha/uInlay.x;
        if(kind<.55){float k=coverage*plate;rgb=mix(rgb,hue,k);a=mix(a,1.,k);}
        else if(kind<.88){rgb=mix(rgb,hue,.55);}
        else{float k=coverage*plate;rgb=mix(rgb,vec3(1.),1.-k);a=mix(max(a,.96),face*.3,k);}
      }
      coverage=a>0.?a:grid;
    } else coverage*=strength;
  } else if(uMark==1){
    // Halftone: dot area follows tone, so midtones read true; edges are antialiased to one device pixel.
    float r=sqrt(ink.a)*min(uPitch.x,uPitch.y)*.5*uDotScale;
    coverage=ink.a>.003?clamp(r-length(local-uPitch*.5)+.5,0.,1.):0.;
  } else if(ink.a<=0.){
    coverage=0.;
  } else {
    float tone=ink.a,side=min(uPitch.x,uPitch.y);
    vec2 q=local/uPitch,c=uPitch*.5,p=local+.5;
    // Tiles fade with the tone in one ink, as the Studio's do; in source colour the colour already carries it.
    float fade=uSourceColor>.5?1.:tone,gap=max(.5,uPitch.x*.06),grain=hash(cell+SEED);
    vec2 w=(cell+q)*uPitch/uPitch.y;
    if(uMark==2)coverage=fade;
    else if(uMark==3)coverage=box(p,vec2(0.),uPitch-gap)*fade;
    else if(uMark==4){
      // Lego: a gapped brick, lit from above, with a raised stud ringed by its shadow.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb*=1.06-.14*q.y;
      float r=side*.28,d=length(local-c)-r,lit=clamp(dot(c-local,vec2(.6,.8))/r,-1.,1.);
      rgb=mix(rgb,mix(rgb,vec3(1.),.2+.12*lit),cover(d));
      rgb=mix(rgb,rgb*.72,cover(abs(d)-max(.5,side*.04)));
    } else if(uMark==5){
      // Voxel: an isometric cube; top, left and right faces at full, .72 and .42 strength.
      float h=.5*abs(q.x-.5);
      coverage=cover(-min(q.y-h,1.-h-q.y)*uPitch.y)*cover(-min(q.x,1.-q.x)*uPitch.x);
      coverage*=mix(q.x<.5?.72:.42,1.,cover((q.y-(.5-h))*uPitch.y))*fade;
    } else if(uMark==6){
      // Disco: a gapped mirror tile, its upper facet catching light and its lower in shade.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb=q.y<.35?mix(rgb,vec3(1.),.1+grain*.25):q.y>.65?rgb*.75:rgb;
    } else if(uMark==18){
      // Tick: a printed glow. A smooth wash carries the light; over it every cell holds one short upright tick whose strength
      // steps through four levels by a 4x4 ordered threshold, so the mid tones read as a crisp dither of ticks that brightens
      // toward the light and melts into the wash at its core. With a ramp the wash runs through it and the ticks sit a step up.
      ivec2 b=ivec2(mod(cell,4.));
      float th=(BAYER[b.y*4+b.x]+.5)/16.;
      float tw=max(1.,floor(uPitch.x*.28+.5)),tl=max(2.,floor(uPitch.y*.46+.5));
      vec2 lo=floor(c-vec2(tw,tl)*.5);
      float bar=box(p,lo,lo+vec2(tw,tl));
      float lvl=clamp(floor(tone*4.+th)/4.,0.,1.);
      float melt=1.-smoothstep(.7,.96,tone);
      float at=bar*melt*(.42+.58*lvl);
      bool ramped=uRampCount>1.5&&uSourceColor<.5;
      float aw=ramped?pow(smoothstep(.08,.88,tone),1.4):tone*tone*.92;
      vec3 W=ramped?rampAt(tone):rgb,T=ramped?rampAt(min(1.,lvl+.38)):rgb;
      float a=at+aw*(1.-at);
      rgb=a>0.?(T*at+W*aw*(1.-at))/a:W;
      coverage=a;
    } else if(uMark==19){
      // Bayer: one gapped square a cell, on or off by a 4x4 ordered threshold at two strengths, so a picture steps through
      // empty, half and full squares in the brand's tones, as pixel-dithered art does.
      ivec2 b=ivec2(mod(cell,4.));
      float th=(BAYER[b.y*4+b.x]+.5)/16.,g=max(1.,floor(min(uPitch.x,uPitch.y)*(1.-uDotScale)+.5));
      float lvl=tone>.5+th*.5?1.:tone>th*.5?.5:0.;
      // An empty cell keeps a small faint square, so the ground reads as a dot grid that the picture fills.
      vec2 d=floor(c-max(1.,floor(min(uPitch.x,uPitch.y)*.3))*.5);
      coverage=lvl>0.?box(p,vec2(0.),uPitch-g)*lvl:box(p,d,d+max(1.,floor(min(uPitch.x,uPitch.y)*.3)))*.35;
    } else if(uMark==7){
      // Dither: an ordered 4x4 Bayer screen at about five dots a cell, lit where the cell's tone passes the threshold.
      ivec2 b=ivec2(mod(floor(frag/max(1.,floor(side/5.))),4.));
      coverage=tone>(BAYER[b.y*4+b.x]+.5)/16.?1.:0.;
    } else if(uMark==8){
      // Hex: a flat-topped hexagon filling the cell.
      vec2 h=abs((local-c)/(uPitch*.49));
      coverage=cover(max(h.y-.866,h.x*.866+h.y*.5-.866)*side*.49)*fade;
    } else if(uMark==9){
      // LED: a round lamp with a soft halo and a specular glint, separated by an unlit matrix.
      float r=side*.39,d=length(local-c);
      coverage=max(cover(d-r),.3*exp(-pow(max(0.,d-r)/(side*.12),2.)))*fade;
      rgb=mix(rgb,vec3(1.),.35*disc(local,uPitch*vec2(.43,.4),side*.11));
    } else if(uMark==10){
      // CMYK: the cell's hue separated into offset cyan, magenta and yellow dots, each sized by its share of the tone. The
      // key screen carries the neutral share in the ink's own lightness, since a light ink on a dark page has no black.
      float top=max(rgb.r,max(rgb.g,rgb.b)),low=min(rgb.r,min(rgb.g,rgb.b));
      vec3 cmy=(top-rgb)/max(top,.001);
      float a=0.;vec3 col=vec3(1.);
      lay(col,a,vec3(top),disc(local,c,side*.48*sqrt(tone*low/max(top,.001))));
      lay(col,a,vec3(0.,1.,1.),disc(local,uPitch*vec2(.36,.36),side*.48*sqrt(tone*cmy.x)));
      lay(col,a,vec3(1.,0.,1.),disc(local,uPitch*vec2(.64,.36),side*.48*sqrt(tone*cmy.y)));
      lay(col,a,vec3(1.,1.,0.),disc(local,uPitch*vec2(.5,.66),side*.48*sqrt(tone*cmy.z)));
      rgb=col;coverage=a;
    } else if(uMark==11||uMark==16){
      // Stipple and pointillism: four jittered marks a cell, their size following the tone.
      coverage=0.;vec3 col=rgb;
      for(int m=0;m<4;m++){
        vec2 o=vec2(float(m%2),float(m/2));
        float j=hash(cell*2.+o+SEED),jy=hash(cell+o*11.+SEED+1.);
        vec2 at=((o+.5)/2.+(vec2(j,jy)-.5)*ROUGH*.28)*uPitch;
        float r=min(min(min(at.x,uPitch.x-at.x),min(at.y,uPitch.y-at.y)),side*min(.245,.21*sqrt(tone)*(1.-ROUGH*j*.35)));
        float k=uMark==11?disc(local,at,r):ellipse(local,at,vec2(r,r*.64),j*3.14159);
        if(uMark==16&&k>coverage)col=uSourceColor>.5?clamp(rgb+(j-.5)*ROUGH*.25*vec3(1.,-.4,-1.),0.,1.):rgb*(1.+(j-.5)*ROUGH*.5);
        coverage=max(coverage,k);
      }
      rgb=col;
    } else if(uMark==12||uMark==13){
      // Engraving and crosshatch: parallel cuts whose weight follows the tone; crossings join only in the darker tones.
      float cv=tone*(1.-ROUGH*grain*.3),px=uPitch.y,P=uLine.x,W=uLine.y*.72*P;
      coverage=cuts(w,DIR,P,min(.94*P,W*cv),px);
      if(uMark==13){
        coverage=max(coverage,cuts(w,vec2(-DIR.y,DIR.x),P,min(.94*P,W*max(0.,cv*1.5-.3)),px)*step(.2,cv));
        coverage=max(coverage,cuts(w,normalize(DIR+vec2(-DIR.y,DIR.x)),P,min(.94*P,W*max(0.,cv*2.-1.2)),px)*step(.6,cv));
      }
      // Sparkle: now and then a lit cell catches a small bright square, picked afresh a few times a second.
      if(uLine.z>0.&&tone>.2&&hash(cell*1.7+uInlay.z*.53)<uLine.z){float sq=max(1.,floor(side*.3+.5));vec2 lo=floor(c-sq*.5);float k=box(p,lo,lo+sq);coverage=max(coverage,k);rgb=mix(rgb,vec3(1.),k*.6);}
    } else if(uMark==14){
      // Woodblock: broad carved bands in five stepped weights, their edges wavering along the grain.
      float cv=ceil(tone*(1.-ROUGH*grain*.3)*5.)/5.,width=min(.94,.72*cv);
      float proj=dot(vec2(-DIR.y,DIR.x),w),line=floor(proj+.5),along=dot(DIR,w);
      float cut=sin(along*5.3+line*1.9+SEED)*.5+sin(along*13.1+line)*.25;
      coverage=cover((abs(proj-line)-width*.5*(1.+ROUGH*cut*.5))*uPitch.y);
    } else if(uMark==15){
      // Risograph: two offset screens, the main ink and the coral second ink, misregistered along the screen angle.
      float split=uSourceColor>.5?clamp(.5+(rgb.r-rgb.b)*.5,0.,1.):.5,r=side*min(.48,.44*sqrt(tone));
      float a=0.;vec3 col=rgb;
      lay(col,a,rgb,disc(local,c,r*sqrt(.35+(1.-split)*.65)));
      lay(col,a,SECOND,disc(local,c+DIR*.2*.38*side,r*sqrt(.3+split*.7)*(1.-ROUGH*hash(cell+SEED+13.)*.3)));
      rgb=col;coverage=a;
    } else coverage=0.;
  }
  outColor=vec4(rgb*coverage+under.rgb*(1.-coverage),coverage+under.a*(1.-coverage));
}`,Xt=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uTexel;
out vec4 outColor;
vec2 here(){return gl_FragCoord.xy*uTexel;}
`,ti=Xt+`
uniform sampler2D uVelocity;
uniform vec2 uFrom, uTo, uForce;
uniform float uAspect, uRadius;
float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);return length(pa-ba*h);}
void main(){
  vec2 uv=here(),scale=vec2(uAspect,1.);
  float d=segment(uv*scale,uFrom*scale,uTo*scale);
  outColor=vec4(texture(uVelocity,uv).xy+uForce*exp(-d*d/(uRadius*uRadius)),0.,1.);
}`,ni=Xt+`
uniform sampler2D uVelocity;
void main(){
  vec2 uv=here();
  float l=texture(uVelocity,uv-vec2(uTexel.x,0.)).y,r=texture(uVelocity,uv+vec2(uTexel.x,0.)).y;
  float t=texture(uVelocity,uv+vec2(0.,uTexel.y)).x,b=texture(uVelocity,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4(.5*(r-l-t+b),0.,0.,1.);
}`,ri=Xt+`
uniform sampler2D uVelocity, uCurl;
uniform float uStrength, uDt;
void main(){
  vec2 uv=here();
  float l=texture(uCurl,uv-vec2(uTexel.x,0.)).x,r=texture(uCurl,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uCurl,uv+vec2(0.,uTexel.y)).x,b=texture(uCurl,uv-vec2(0.,uTexel.y)).x,c=texture(uCurl,uv).x;
  vec2 force=.5*vec2(abs(t)-abs(b),abs(r)-abs(l));
  force=force/(length(force)+1e-4)*uStrength*c;
  force.y=-force.y;
  outColor=vec4(clamp(texture(uVelocity,uv).xy+force*uDt,-1000.,1000.),0.,1.);
}`,oi=Xt+`
uniform sampler2D uVelocity;
void main(){
  vec2 uv=here(),c=texture(uVelocity,uv).xy;
  float l=texture(uVelocity,uv-vec2(uTexel.x,0.)).x,r=texture(uVelocity,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uVelocity,uv+vec2(0.,uTexel.y)).y,b=texture(uVelocity,uv-vec2(0.,uTexel.y)).y;
  if(uv.x-uTexel.x<0.)l=-c.x;
  if(uv.x+uTexel.x>1.)r=-c.x;
  if(uv.y+uTexel.y>1.)t=-c.y;
  if(uv.y-uTexel.y<0.)b=-c.y;
  outColor=vec4(.5*(r-l+t-b),0.,0.,1.);
}`,ai=Xt+`
uniform sampler2D uSource;
uniform float uAmount;
void main(){outColor=vec4(texture(uSource,here()).x*uAmount,0.,0.,1.);}`,ii=Xt+`
uniform sampler2D uPressure, uDivergence;
void main(){
  vec2 uv=here();
  float l=texture(uPressure,uv-vec2(uTexel.x,0.)).x,r=texture(uPressure,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uPressure,uv+vec2(0.,uTexel.y)).x,b=texture(uPressure,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4((l+r+b+t-texture(uDivergence,uv).x)*.25,0.,0.,1.);
}`,si=Xt+`
uniform sampler2D uPressure, uVelocity;
void main(){
  vec2 uv=here();
  float l=texture(uPressure,uv-vec2(uTexel.x,0.)).x,r=texture(uPressure,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uPressure,uv+vec2(0.,uTexel.y)).x,b=texture(uPressure,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4(texture(uVelocity,uv).xy-vec2(r-l,t-b),0.,1.);
}`,li=Xt+`
uniform sampler2D uVelocity;
uniform float uDt, uDissipation;
void main(){
  vec2 uv=here();
  vec2 back=uv-uDt*texture(uVelocity,uv).xy*uTexel;
  outColor=vec4(texture(uVelocity,back).xy/(1.+uDissipation*uDt),0.,1.);
}`,Tn=new Set,Ht=0,$r=0,Jo=null,ln=[],kn=0,Xn=1,nr=0,Zo=0;function ci(e){Ht=0,kn&&e>kn&&(ln.push(e-kn),ln.length>120&&ln.shift()),kn=e,$r=performance.now();let r=[...Tn];Tn.clear();for(let o of r)try{o(e)}catch(a){typeof console<"u"&&console.error(a)}_t?.endFrame(e);let t=performance.now()-$r;if(nr=.9*nr+.1*t,e-Zo>500){Zo=e;let o=da(),a=!!_t?.overloaded;(nr>.5*o||a)&&Xn<3?Xn++:nr<.2*o&&!a&&Xn>1&&Xn--}Tn.size||(kn=0)}var ui=()=>Xn;function fr(e){Tn.add(e),Ht&&Jo!==requestAnimationFrame&&(Ht=0),Ht||(Jo=requestAnimationFrame,Ht=requestAnimationFrame(ci))}function dr(e){Tn.delete(e),!Tn.size&&Ht&&(cancelAnimationFrame(Ht),Ht=0,kn=0)}function da(){if(ln.length<20)return 1e3/60;let e=[...ln].sort((r,t)=>r-t);return Math.min(1e3/60,Math.max(1e3/360,e[Math.floor(.2*e.length)]))}var Wn=new Set,Jr=new Set,Zr=new Set,eo=new Set,to=new Set,Hr=!1,ea=null,rr=null,or=null,Nn=null,ta=e=>{let r=null;for(let t of Wn){if(t.target===window){(!t.near||t.near()||t.inside)&&t.move(e);continue}r??(r=e.composedPath()),r.includes(t.target)?(t.inside=!0,t.move(e)):t.inside&&(t.inside=!1,t.leave())}},hi=()=>{for(let e of Wn)e.inside=!1,e.leave()},fi=()=>{for(let e of[...Jr])e()},di=()=>{for(let e of[...Zr])e()},na=()=>{for(let e of[...eo])e()},mi=e=>{for(let r of[...to])r(e)};function ra(){let e=Wn.size+Jr.size+Zr.size+eo.size+to.size>0;if(typeof document>"u"||(ea!==document&&(Hr=!1,ea=document,rr=or=null,Nn=null),e===Hr))return;Hr=e;let r=e?"addEventListener":"removeEventListener";if(typeof window<"u"&&(window[r]?.("pointermove",ta,{capture:!0,passive:!0}),window[r]?.("pointerdown",ta,{capture:!0,passive:!0})),document[r]?.("pointerleave",hi),document[r]?.("visibilitychange",fi),(typeof document>"u"?void 0:document.fonts)?.[r]?.("loadingdone",mi),rr??(rr=typeof matchMedia=="function"?matchMedia("(prefers-reduced-motion: reduce)"):null),or??(or=typeof matchMedia=="function"?matchMedia("(prefers-color-scheme: dark)"):null),rr?.[r]?.("change",di),or?.[r]?.("change",na),e){Nn??(Nn=typeof MutationObserver=="function"?new MutationObserver(na):null);for(let t of[document.documentElement,document.body])t&&Nn?.observe(t,{attributes:!0,attributeFilter:["class","data-theme","data-mode","style"]})}else Nn?.disconnect()}var Rn=(e,r)=>(e.add(r),ra(),()=>{e.delete(r)&&ra()});function pi(e){let r=e.target;if(typeof window>"u"||r===window||typeof document>"u")return Rn(Wn,e);let t=r,o=t.getRootNode?.();if(t.ownerDocument===document&&(!o||o===document))return Rn(Wn,e);let a=e.move,l=()=>e.leave();return t.addEventListener("pointermove",a,{passive:!0}),t.addEventListener("pointerdown",a,{passive:!0}),t.addEventListener("pointerleave",l),()=>{t.removeEventListener("pointermove",a),t.removeEventListener("pointerdown",a),t.removeEventListener("pointerleave",l)}}var gi=e=>Rn(Jr,e),vi=e=>Rn(Zr,e),ma=e=>Rn(eo,e),qn=new Map,bn=null,Xr=new Map,pa=e=>r=>{for(let t of r)for(let o of[...e.get(t.target)??[]])o(t)},ga=(e,r,t)=>{let o=e.get(r);return o?(o.add(t),!1):(e.set(r,new Set([t])),!0)},va=(e,r,t)=>{let o=e.get(r);return!(!o?.delete(t)||o.size)&&(e.delete(r),!0)};function Wr(e,r){return typeof ResizeObserver!="function"?()=>{}:(bn??(bn=new ResizeObserver(pa(qn))),ga(qn,e,r)?bn.observe(e):queueMicrotask(()=>{qn.get(e)?.has(r)&&r({target:e})}),()=>{va(qn,e,r)&&bn?.unobserve(e),qn.size||(bn?.disconnect(),bn=null)})}var xi=268435456,ar=[1,.85,.7,.58,.5],yi=class{constructor(){this.lost=!1,this.level=0,this.programs=new Map,this.atlases=new Map,this.vertex=null,this.vao=null,this.clients=new Set,this.parallel=null,this.timer=null,this.queries=[],this.open=null,this.drew=!1,this.gpuMs=[],this.cpuMs=[],this.changedAt=0,this.lostTimer=0,this.renderer="",this.overloaded=!1,this.onLost=e=>{e.preventDefault(),this.lost=!0,this.reset();for(let r of[...this.clients])r.lost();clearTimeout(this.lostTimer),this.lostTimer=setTimeout(()=>{if(this.lost){this.canvas.removeEventListener?.("webglcontextlost",this.onLost),this.canvas.removeEventListener?.("webglcontextrestored",this.onRestored);try{this.create()}catch{return}this.restored()}},1e3)},this.onRestored=()=>{clearTimeout(this.lostTimer),this.lost=!1,this.restored()},this.idleTimer=0,this.create()}create(){let e=null,r=null,t={alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,preserveDrawingBuffer:!0,powerPreference:"high-performance"};if(typeof document<"u"&&(e=document.createElement("canvas"),r=e.getContext("webgl2",t)),!r&&typeof OffscreenCanvas=="function")try{e=new OffscreenCanvas(1,1),r=e.getContext("webgl2",t)}catch{r=null}if(!r||!e)throw new Error("WebGL2 is not available for the glyph field.");this.canvas=e,this.gl=r,this.lost=!1,e.width=e.height=1,this.parallel=r.getExtension("KHR_parallel_shader_compile"),this.timer=r.getExtension("EXT_disjoint_timer_query_webgl2");let o=r.getExtension("WEBGL_debug_renderer_info");this.renderer=String(r.getParameter(o?o.UNMASKED_RENDERER_WEBGL:r.RENDERER)??""),e.addEventListener?.("webglcontextlost",this.onLost),e.addEventListener?.("webglcontextrestored",this.onRestored);let a=!r.getExtension("EXT_color_buffer_float")&&!r.getExtension("EXT_color_buffer_half_float");this.program(ha(a)),this.program(fa)}restored(){for(let e of[...this.clients])e.restored()}reset(){this.programs.clear(),this.atlases.clear(),this.vertex=null,this.vao=null,this.queries=[],this.open=null,this.gpuMs=[],this.cpuMs=[]}join(e){this.clients.add(e),clearTimeout(this.idleTimer)}leave(e){this.clients.delete(e),this.clients.size?this.fit():(this.lost||(this.canvas.width=this.canvas.height=1,this.level=0),clearTimeout(this.idleTimer),this.idleTimer=setTimeout(()=>{this.clients.size||this.dispose()},3e3))}dispose(){if(clearTimeout(this.lostTimer),this.canvas.removeEventListener?.("webglcontextlost",this.onLost),this.canvas.removeEventListener?.("webglcontextrestored",this.onRestored),!this.lost)try{this.gl.getExtension("WEBGL_lose_context")?.loseContext()}catch{}this.reset(),_t===this&&(_t=null)}program(e){let r=this.programs.get(e);if(r)return r;let t=this.gl,o=(s,f)=>{let m=t.createShader(s);return t.shaderSource(m,f),t.compileShader(m),m};this.vertex??(this.vertex=o(t.VERTEX_SHADER,`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`));let a=t.createProgram(),l=o(t.FRAGMENT_SHADER,e);t.attachShader(a,this.vertex),t.attachShader(a,l),t.linkProgram(a);let c={program:a,locations:null,fragment:l};return this.programs.set(e,c),c}linked(e,r=!1){if(e.locations)return!0;let t=this.gl;if(!r&&this.parallel&&!t.getProgramParameter(e.program,this.parallel.COMPLETION_STATUS_KHR))return!1;if(!t.getProgramParameter(e.program,t.LINK_STATUS)){if(t.isContextLost())return!1;throw new Error(e.fragment&&t.getShaderInfoLog(e.fragment)||t.getProgramInfoLog(e.program)||"Glyph field program failed to link.")}let o={};for(let a=t.getProgramParameter(e.program,t.ACTIVE_UNIFORMS)-1;a>=0;a--){let l=t.getActiveUniform(e.program,a).name.replace(/\[0\]$/,"");o[l]=t.getUniformLocation(e.program,l)}return e.locations=o,!0}get canCompileInParallel(){return!!this.parallel}vertexArray(){return this.vao??(this.vao=this.gl.createVertexArray())}atlas(e,r,t){let o=this.atlases.get(e);if(o)o.refs||(this.atlases.delete(e),this.atlases.set(e,o));else{let a=this.gl,l=a.createTexture();a.bindTexture(a.TEXTURE_2D,l);for(let[c,s]of[[a.TEXTURE_MIN_FILTER,a.NEAREST],[a.TEXTURE_MAG_FILTER,a.NEAREST],[a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE],[a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE]])a.texParameteri(a.TEXTURE_2D,c,s);o={key:e,texture:l,refs:0,final:!1,users:new Set,bytes:0},this.atlases.set(e,o),this.paintAtlas(o,r)}return o.refs++,o.users.add(t),o}hasAtlas(e){return this.atlases.has(e)}paintAtlas(e,r){let t=this.gl,{image:o,final:a}=r();t.bindTexture(t.TEXTURE_2D,e.texture),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.texImage2D(t.TEXTURE_2D,0,t.RGBA8,t.RGBA,t.UNSIGNED_BYTE,o),e.bytes=o.width*o.height*4,e.final=a;for(let l of[...e.users])l()}releaseAtlas(e,r){e&&e.users.delete(r)&&(--e.refs>0||this.evictAtlases())}evictAtlases(){let e=[...this.atlases.values()].filter(t=>!t.refs),r=e.length-32;for(let t of e){if(r<=0&&!this.overBudget)break;r--,this.atlases.delete(t.key),this.lost||this.gl.deleteTexture(t.texture)}}fit(){if(this.lost)return;let e=1,r=1;for(let a of this.clients){let[l,c]=a.size();e=Math.max(e,l),r=Math.max(r,c)}let t=this.canvas,o=a=>256*Math.ceil(a/256);t.width*t.height>o(e)*o(r)*2&&(t.width=o(e),t.height=o(r))}get bytes(){let e=this.canvas.width*this.canvas.height*4*2;for(let r of this.clients)e+=r.bytes();for(let r of this.atlases.values())e+=r.bytes;return e}get overBudget(){return this.bytes>xi}get roomy(){return this.bytes<2281701376e-1}begin(e,r){let t=this.canvas;if(t.width<e||t.height<r){let o=a=>256*Math.ceil(a/256);t.width=Math.max(t.width,o(e)),t.height=Math.max(t.height,o(r))}if(!this.drew&&(this.drew=!0,this.timer&&!this.open&&this.queries.length<4)){let o=this.gl.createQuery();o&&(this.gl.beginQuery(this.timer.TIME_ELAPSED_EXT,o),this.open=o)}}present(e,r,t){e.globalCompositeOperation="copy",e.imageSmoothingEnabled=!1,e.drawImage(this.canvas,0,this.canvas.height-t,r,t,0,0,r,t)}endFrame(e){if(this.lost)return void(this.drew=!1);let r=this.gl,t=this.timer;if(this.drew&&(this.cpuMs.push(performance.now()-$r),this.cpuMs.length>60&&this.cpuMs.shift(),t&&this.open&&(r.endQuery(t.TIME_ELAPSED_EXT),this.queries.push({query:this.open,frame:e}),this.open=null)),this.drew=!1,t){let o=r.getParameter(t.GPU_DISJOINT_EXT);for(;this.queries.length&&r.getQueryParameter(this.queries[0].query,r.QUERY_RESULT_AVAILABLE);){let{query:a}=this.queries.shift();o||(this.gpuMs.push(r.getQueryParameter(a,r.QUERY_RESULT)/1e6),this.gpuMs.length>60&&this.gpuMs.shift()),r.deleteQuery(a)}}this.adapt(e)}adapt(e){let r=da(),t=this.gpuMs.length>=5&&Math.min(...this.gpuMs.slice(-5))>1.5*r,o=this.gpuMs.length>=10||t?this.gpuMs:null,a;if(o)a=[...o].sort((c,s)=>c-s)[Math.floor(.75*o.length)]/r;else{if(ln.length<30||this.cpuMs.length<10)return;let c=ln.slice(-30).sort((f,m)=>f-m),s=[...this.cpuMs].sort((f,m)=>f-m)[this.cpuMs.length>>1];a=c[Math.floor(.75*c.length)]/r>1.6&&s<.5*r?1:.5}if(this.overloaded=a>.8&&this.atMinimum,e-this.changedAt<(a>.8?800:4e3))return;let l=this.level;if(a>2?l=ar.length-1:a>.8&&l<ar.length-1?l++:a<.3&&l>0&&l--,l!==this.level){this.level=l,this.changedAt=e,this.gpuMs=[],this.cpuMs=[];for(let c of[...this.clients])c.rescale()}}get scale(){return ar[this.level]}get atMinimum(){return this.level===ar.length-1}},_t=null,oa=!1;function no(){if(_t||oa)return _t;try{_t=new yi}catch{oa=!0}return _t}var xa=()=>_t,ya=new WeakSet,Ma=e=>ya.has(e),Mi=/^[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|^[\u{20000}-\u{3fffd}]/u,wa=e=>Mi.test(e),wi=class{constructor(e,r,t){this.previous=null,this.peak=0,this.width=e,this.height=r,this.span=t??Math.min(e,r);let o=e*r;this.pixels=new Uint8Array(4*o),this.signal=new Float32Array(o),this.offsetX=new Float32Array(o),this.offsetY=new Float32Array(o),this.driftX=new Float32Array(o),this.driftY=new Float32Array(o),this.u=new Float32Array(o),this.v=new Float32Array(o),this.ink=new Float32Array(o),this.a=new Float32Array(o),this.b=new Float32Array(o),this.c=new Float32Array(o),this.pressure=new Float32Array(o),this.pressureNext=new Float32Array(o),this.divergence=new Float32Array(o),this.curl=new Float32Array(o)}get active(){return this.peak>2e-4}clear(){for(let e of[this.u,this.v,this.ink,this.a,this.b,this.c,this.pressure,this.pressureNext,this.divergence,this.curl,this.signal,this.pixels,this.offsetX,this.offsetY,this.driftX,this.driftY])e.fill(0);this.previous=null,this.peak=0}leave(){this.previous=null}move(e,r,t,o=performance.now()){if(!Number.isFinite(e+r+t+o))return;e=Math.max(0,Math.min(1,e)),r=Math.max(0,Math.min(1,r)),t=Math.max(.1,Math.min(1,t));let a=this.previous;if(this.previous={x:e,y:r,time:o},!a)return;let l=(e-a.x)*(this.width-1),c=(r-a.y)*(this.height-1),s=Math.hypot(l,c);if(s<.001)return;let f=this.span,m=o>a.time?Math.max(1/240,(o-a.time)/1e3):1/60,d=Math.min(12,s/f/m),x=1-Math.exp(-d/2.2),v=f*(.022+.075*t)*(.65+.95*x),w=Math.min(128,Math.max(1,Math.ceil(s/(.4*v)))),n=s/v*(.32+.22*x)/w,b=l/s,H=c/s,F=-H,X=b,oe=s*(2+18*x)/w;for(let M=0;M<w;M++){let L=(M+.5)/w,B=(a.x+(e-a.x)*L)*(this.width-1),te=(a.y+(r-a.y)*L)*(this.height-1),Te=Math.max(1,Math.floor(B-3*v)),Me=Math.min(this.width-2,Math.ceil(B+3*v)),N=Math.max(1,Math.floor(te-3*v)),me=Math.min(this.height-2,Math.ceil(te+3*v));for(let ye=N;ye<=me;ye++)for(let A=Te;A<=Me;A++){let D=((A-B)*b+(ye-te)*H)/v,O=((A-B)*F+(ye-te)*X)/v,Z=Math.exp(-D*D*.65-O*O*1.7),ie=ye*this.width+A;this.ink[ie]=1-(1-this.ink[ie])*Math.exp(-Z*n);let Be=1-O*O*.55,ge=D*O*.7;this.u[ie]=Math.max(-80,Math.min(80,this.u[ie]+(b*Be+F*ge)*Z*oe)),this.v[ie]=Math.max(-80,Math.min(80,this.v[ie]+(H*Be+X*ge)*Z*oe))}}this.peak=1}read(e,r,t){let o=0|(r=Math.max(.5,Math.min(this.width-1.5,r))),a=0|(t=Math.max(.5,Math.min(this.height-1.5,t))),l=r-o,c=t-a,s=a*this.width+o;return(e[s]*(1-l)+e[s+1]*l)*(1-c)+(e[s+this.width]*(1-l)+e[s+this.width+1]*l)*c}sample(e,r){return this.read(this.signal,e*(this.width-1),r*(this.height-1))}displacement(e,r,t){t[0]=this.read(this.offsetX,e*(this.width-1),r*(this.height-1)),t[1]=this.read(this.offsetY,e*(this.width-1),r*(this.height-1))}step(e){if(!this.active||!Number.isFinite(e))return;let r=Math.max(0,Math.min(.05,e)),t=this.width,o=this.height;for(;r>1e-7;){let a=Math.min(.016666666666666666,r);r-=a;let l=Math.exp(-1.9*a),c=Math.exp(-3.2*a);for(let f=1;f<o-1;f++)for(let m=1;m<t-1;m++){let d=f*t+m,x=Math.max(.5,Math.min(t-1.5,m-this.u[d]*a)),v=Math.max(.5,Math.min(o-1.5,f-this.v[d]*a)),w=0|x,n=0|v,b=x-w,H=v-n,F=n*t+w,X=(1-b)*(1-H),oe=b*(1-H),M=(1-b)*H,L=b*H;this.a[d]=(this.u[F]*X+this.u[F+1]*oe+this.u[F+t]*M+this.u[F+t+1]*L)*l,this.b[d]=(this.v[F]*X+this.v[F+1]*oe+this.v[F+t]*M+this.v[F+t+1]*L)*l,this.c[d]=(this.ink[F]*X+this.ink[F+1]*oe+this.ink[F+t]*M+this.ink[F+t+1]*L)*c}[this.u,this.a]=[this.a,this.u],[this.v,this.b]=[this.b,this.v],[this.ink,this.c]=[this.c,this.ink];for(let f=1;f<o-1;f++)for(let m=1;m<t-1;m++){let d=f*t+m;this.curl[d]=.5*(this.v[d+1]-this.v[d-1]-this.u[d+t]+this.u[d-t])}for(let f=1;f<o-1;f++)for(let m=1;m<t-1;m++){let d=f*t+m,x=Math.abs(this.curl[d+1])-Math.abs(this.curl[d-1]),v=Math.abs(this.curl[d+t])-Math.abs(this.curl[d-t]),w=Math.hypot(x,v)+1e-4,n=this.curl[d]*a*10,b=Math.hypot(this.u[d],this.v[d]);this.u[d]+=v/w*n,this.v[d]-=x/w*n;let H=Math.min(1,b/(Math.hypot(this.u[d],this.v[d])+1e-6));this.u[d]*=H,this.v[d]*=H,this.divergence[d]=-.5*(this.u[d+1]-this.u[d-1]+this.v[d+t]-this.v[d-t])}this.pressure.fill(0);for(let f=0;f<4;f++){for(let m=1;m<o-1;m++)for(let d=1;d<t-1;d++){let x=m*t+d;this.pressureNext[x]=.25*(this.divergence[x]+this.pressure[x-1]+this.pressure[x+1]+this.pressure[x-t]+this.pressure[x+t])}[this.pressure,this.pressureNext]=[this.pressureNext,this.pressure]}let s=0;for(let f=1;f<o-1;f++)for(let m=1;m<t-1;m++){let d=f*t+m;this.u[d]=Math.max(-80,Math.min(80,this.u[d]-.5*(this.pressure[d+1]-this.pressure[d-1]))),this.v[d]=Math.max(-80,Math.min(80,this.v[d]-.5*(this.pressure[d+t]-this.pressure[d-t]))),this.driftX[d]+=(3.6*this.u[d]-58*this.offsetX[d]-12*this.driftX[d])*a,this.driftY[d]+=(3.6*this.v[d]-58*this.offsetY[d]-12*this.driftY[d])*a,this.offsetX[d]=Math.max(-2,Math.min(2,this.offsetX[d]+this.driftX[d]*a)),this.offsetY[d]=Math.max(-2,Math.min(2,this.offsetY[d]+this.driftY[d]*a)),this.signal[d]=1-Math.exp(.06*-Math.hypot(this.u[d],this.v[d])-.16*this.ink[d]),s=Math.max(s,this.signal[d])}this.peak=s}if(this.active)for(let a=0;a<this.ink.length;a++){let l=Math.round(65535*Math.min(1,this.signal[a]));this.pixels[4*a]=l>>>8,this.pixels[4*a+1]=255&l,this.pixels[4*a+2]=Math.round(128+63.5*this.offsetX[a]),this.pixels[4*a+3]=Math.round(128+63.5*this.offsetY[a])}else this.clear()}};function Ue(e,r,t,o,a){if(!(a<1))for(let l=0;l<2;l++){for(let c=0;c<o;c++){let s=0,f=c*t;for(let m=-a;m<=a;m++)s+=e[f+Math.max(0,Math.min(t-1,m))];for(let m=0;m<t;m++)r[f+m]=s/(2*a+1),s+=e[f+Math.min(t-1,m+a+1)]-e[f+Math.max(0,m-a)]}for(let c=0;c<t;c++){let s=0;for(let f=-a;f<=a;f++)s+=r[Math.max(0,Math.min(o-1,f))*t+c];for(let f=0;f<o;f++)e[f*t+c]=s/(2*a+1),s+=r[Math.min(o-1,f+a+1)*t+c]-r[Math.max(0,f-a)*t+c]}}}var Vr=new Float32Array(0);function ba(e,r,t,o,a){let l=r*t,c=a&&a.width===r&&a.height===t?a:{width:r,height:t,subject:new Float32Array(l),depth:new Float32Array(l),key:"none"},{subject:s,depth:f}=c,m=0;for(let n=0;n<l;n++)e[4*n+3]<250&&m++;let d=n=>(.2126*e[4*n]+.7152*e[4*n+1]+.0722*e[4*n+2])/255,x="none",v=0;if(m>.01*l)x="alpha";else if(o)x="mask";else{let n=0,b=0,H=0,F=Math.max(1,Math.round(.03*Math.min(r,t)));for(let X=0;X<t;X++)for(let oe=0;oe<r;oe++){if(oe>=F&&X>=F&&oe<r-F&&X<t-F)continue;let M=d(X*r+oe);n+=M,b+=M*M,H++}v=n/Math.max(1,H),Math.sqrt(Math.max(0,b/Math.max(1,H)-v*v))<.07&&(x="ground")}for(let n=0;n<l;n++){let b=e[4*n+3]/255,H=d(n),F=1;if(x==="alpha")F=b;else if(x==="ground"){let X=Math.max(0,Math.min(1,(Math.abs(H-v)-.035)/.12));F=X*X*(3-2*X)}s[n]=F*(o?Math.max(0,Math.min(1,o[n])):1),f[n]=H*b}c.key=x,Vr.length<l&&(Vr=new Float32Array(l));let w=Vr;return Ue(s,w,r,t,Math.max(1,Math.round(.02*Math.min(r,t)))),Ue(f,w,r,t,Math.max(1,Math.round(.035*Math.min(r,t)))),c}var zn=11,at=e=>Math.max(0,Math.min(1,e)),q=(e,r,t)=>{let o=at((t-e)/(r-e));return o*o*(3-2*o)};function xt(e,r,t=256){let o=0;for(let s=0;s<e.length;s++)e[s]>o&&(o=e[s]);if(o<=0)return 0;let a=new Uint32Array(t);for(let s=0;s<e.length;s++)a[Math.min(t-1,Math.floor(Math.max(0,e[s])/o*t))]++;let l=0,c=e.length*r;for(let s=0;s<t;s++)if(l+=a[s],l>=c)return(s+1)/t*o;return o}var bi=class{constructor(e){this.n=e,this.arrays=[],this.next=0}take(e){this.next===this.arrays.length&&this.arrays.push(new Float32Array(this.n));let r=this.arrays[this.next++];return e?r.set(e):r.fill(0),r}reset(){this.next=0}},ir=null;function sn(e,r,t,o,a){let l=2*a+1;for(let c=0;c<o;c++){let s=c*t,f=0;for(let m=-a;m<=a;m++)f+=e[s+Math.max(0,Math.min(t-1,m))];for(let m=0;m<t;m++)r[s+m]=f/l,f+=e[s+Math.min(t-1,m+a+1)]-e[s+Math.max(0,m-a)]}for(let c=0;c<t;c++){let s=0;for(let f=-a;f<=a;f++)s+=r[Math.max(0,Math.min(o-1,f))*t+c];for(let f=0;f<o;f++)e[f*t+c]=s/l,s+=r[Math.min(o-1,f+a+1)*t+c]-r[Math.max(0,f-a)*t+c]}}function jr(e,r,t,o,a,l,c){let s=t*o,f=c.take(),m=c.take(r),d=c.take(e),x=c.take(),v=c.take();for(let w=0;w<s;w++)x[w]=r[w]*r[w],v[w]=r[w]*e[w];sn(m,f,t,o,a),sn(d,f,t,o,a),sn(x,f,t,o,a),sn(v,f,t,o,a);for(let w=0;w<s;w++){let n=(v[w]-m[w]*d[w])/(x[w]-m[w]*m[w]+l);x[w]=n,v[w]=d[w]-n*m[w]}sn(x,f,t,o,a),sn(v,f,t,o,a);for(let w=0;w<s;w++)e[w]=x[w]*r[w]+v[w]}function Yr(e,r,t,o,a,l=2){for(let c=0;c<l;c++){for(let s=0;s<o;s++)for(let f=0;f<t;f++){let m=s*t+f,d=e[m];f>0&&(d=Math.max(d,Math.min(r[m],e[m-1]*a))),s>0&&(d=Math.max(d,Math.min(r[m],e[m-t]*a),f>0?Math.min(r[m],e[m-t-1]*a):0,f<t-1?Math.min(r[m],e[m-t+1]*a):0)),e[m]=d}for(let s=o-1;s>=0;s--)for(let f=t-1;f>=0;f--){let m=s*t+f,d=e[m];f<t-1&&(d=Math.max(d,Math.min(r[m],e[m+1]*a))),s<o-1&&(d=Math.max(d,Math.min(r[m],e[m+t]*a),f>0?Math.min(r[m],e[m+t-1]*a):0,f<t-1?Math.min(r[m],e[m+t+1]*a):0)),e[m]=d}}}function sr(e,r,t,o,a){for(let l=0;l<o;l++)for(let c=0;c<t;c++){let s=1;for(let f=Math.max(0,c-a);f<=Math.min(t-1,c+a);f++)s=Math.min(s,e[l*t+f]);r[l*t+c]=s}for(let l=0;l<o;l++)for(let c=0;c<t;c++){let s=1;for(let f=Math.max(0,l-a);f<=Math.min(o-1,l+a);f++)s=Math.min(s,r[f*t+c]);e[l*t+c]=s}}function Ei(e,r,t,o,a){let l=t*o,c=Math.min(t,o),s=a.take(),f=a.take(),m=a.take(),d=a.take(),x=a.take();for(let u=0;u<l;u++){let P=e[4*u+3]/255;x[u]=P,s[u]=r[4*u]/255*P,f[u]=r[4*u+1]/255*P,m[u]=r[4*u+2]/255*P,d[u]=(.299*e[4*u]+.587*e[4*u+1]+.114*e[4*u+2])/255*P}let v=a.take(),w=(u,P)=>{let E=a.take(u);return Ue(E,v,t,o,P),E},n=Math.max(2,Math.round(.04*c)),b=Math.max(n+2,Math.round(.12*c)),H=Math.max(2,Math.round(.05*c)),F=w(d,1),X=w(d,n),oe=w(d,b),M=a.take(),L=a.take(),B=a.take(),te=a.take(),Te=a.take();for(let u=0;u<o;u++)for(let P=0;P<t;P++){let E=u*t+P;M[E]=Math.abs(d[E]-F[E]),L[E]=Math.abs(F[E]-X[E]),B[E]=Math.abs(X[E]-oe[E]),te[E]=Math.abs(d[u*t+Math.min(t-1,P+1)]-d[u*t+Math.max(0,P-1)]),Te[E]=Math.abs(d[Math.min(o-1,u+1)*t+P]-d[Math.max(0,u-1)*t+P])}Ue(M,v,t,o,H),Ue(L,v,t,o,H),Ue(B,v,t,o,H),Ue(te,v,t,o,2),Ue(Te,v,t,o,2);let Me=Math.max(.01,xt(M,.9)+xt(L,.9)),N=w(s,1),me=w(f,1),ye=w(m,1),A=a.take(),D=a.take(),O=a.take(),Z=0;for(let u=0;u<l;u++){let P=N[u],E=me[u],ve=ye[u],ce=Math.max(P,E,ve),pe=ce-Math.min(P,E,ve);O[u]=ce,D[u]=ce>.001?pe/ce:0,Z+=pe;let Ce=0;pe>1e-4&&(Ce=ce===P?((E-ve)/pe+6)%6:ce===E?(ve-P)/pe+2:(P-E)/pe+4),A[u]=60*Ce}let ie=q(.02,.07,Z/l),Be=Math.max(2,Math.round(.06*o)),ge=new Float32Array(o);for(let u=0;u<o;u++){let P=0;for(let E=0;E<t;E++)P+=M[u*t+E]+L[u*t+E];ge[u]=P/t}let Ge=.5,Ne=0;for(let u=Math.max(Be,Math.round(.12*o));u<=Math.min(o-Be,Math.round(.88*o));u++){let P=0,E=0,ve=0,ce=0;for(let Q=0;Q<t;Q++){let ue=0,he=0,se=0,Ie=0,be=0,Le=0;for(let ct=1;ct<=Be;ct++){let de=(u-ct)*t+Q,Ve=(u+ct-1)*t+Q;ue+=N[de],he+=me[de],se+=ye[de],Ie+=N[Ve],be+=me[Ve],Le+=ye[Ve]}let Ke=(Math.abs(ue-Ie)+Math.abs(he-be)+Math.abs(se-Le))/Be;P+=Ke,E+=Ke>.12?1:0}let pe=Math.max(2,Math.round(.15*o)),Ce=Math.max(0,u-pe),Re=Math.min(o,u+pe);for(let Q=Ce;Q<u;Q++)ve+=ge[Q];for(let Q=u;Q<Re;Q++)ce+=ge[Q];ve/=u-Ce,ce/=Re-u;let I=q(-.05,.3,(ce-ve)/(ce+ve+1e-4)),W=q(.08,.35,P/t)*(E/t)*I;W>Ne&&(Ne=W,Ge=u/o)}let Ae=q(.15,.45,Ne),Xe=a.take(),j=a.take(),Ze=a.take();for(let u=0;u<l;u++)Xe[u]=Math.min(s[u],f[u],m[u]);sr(Xe,v,t,o,1),Ue(Xe,v,t,o,n);for(let u=0;u<l;u++)j[u]=L[u]+B[u];let it=0,ht=0,ft=0;for(let u=0;u<l;u++)it+=N[u],ht+=me[u],ft+=ye[u];it/=l,ht/=l,ft/=l;let et=w(N,n),st=w(me,n),tt=w(ye,n),Cn=w(N,b),un=w(me,b),hn=w(ye,b);for(let u=0;u<l;u++){let P=Math.hypot(et[u]-it,st[u]-ht,tt[u]-ft),E=Math.hypot(et[u]-Cn[u],st[u]-un[u],tt[u]-hn[u]);Ze[u]=(P+1.5*E)*(.4+.6*D[u]*ie+.4*(1-ie))}let _e=a.take(),dt=a.take(),Ln=a.take(),De=a.take(),Wt=a.take(),kt=a.take(),qe=a.take(),Ye=a.take(),Vt=a.take(),jt=a.take();for(let u=0;u<o;u++)for(let P=0;P<t;P++)jt[u*t+P]=Math.abs(d[Math.min(o-1,u+1)*t+P]-d[Math.max(0,u-1)*t+P]);Ue(jt,v,t,o,1);for(let u=0;u<o;u++)for(let P=0;P<t;P++){let E=u*t+P,ve=(u+.5)/o,ce=A[E],pe=D[E]*ie,Ce=O[E],Re=M[E]+L[E],I=q(175,200,ce)*(1-q(250,275,ce))*q(.08,.25,pe),W=(1-q(45,65,ce)+q(290,330,ce))*q(.2,.45,pe)*q(.3,.55,Ce),Q=(1-q(.15,.35,pe))*q(.45,.7,Ce)*Ae,ue=(1-q(.08,.2,Ce))*Ae,he=Ae>.3?1-q(Ge,Ge+.1,ve):1-q(.4,.8,ve),se=1-q(.02,.06,Re),Ie=1-q(.03,.09,Re);dt[E]=Math.max(I*se,.7*ue*(1-q(.008,.025,Re)),W*Ie*.9)*he,Ln[E]=Math.max(dt[E],Q*se*he),_e[E]=u===0?dt[E]:0,De[E]=q(150,172,ce)*(1-q(232,250,ce))*q(.25,.45,pe),qe[E]=q(1.3,2.2,(te[E]+.004)/(Te[E]+.004))*q(.35,.55,F[E])*(1-q(.1,.18,D[E]*ie))*q(.025,.07,Re)*q(.025,.045,jt[E]);let be=1-q(.18,.4,pe),Le=q(.55,.8,Ce)*q(.05,.12,Re);Wt[E]=Math.max(De[E],.85*be,.8*Le)}Yr(_e,dt,t,o,.995,1),Yr(_e,Ln,t,o,.8,1);let we=0;for(let u=0;u<l;u++)we+=_e[u];let lt=we>.04*l&&Ae>.3;if(lt)for(let u=0;u<o;u++)for(let P=0;P<t;P++)De[u*t+P]*=q(Ge,Ge+.05,(u+.5)/o);if(lt){let u=a.take(),P=a.take(),E=a.take();for(let I=0;I<l;I++)u[I]=.299*et[I]+.587*st[I]+.114*tt[I];for(let I=0;I<o;I++)for(let W=0;W<t;W++)P[I*t+W]=F[Math.min(o-1,I+1)*t+W]-F[Math.max(0,I-1)*t+W];let ve=new Uint8Array(l);for(let I=1;I<o-1;I++)for(let W=0;W<t;W++){let Q=Math.abs(P[I*t+W]),ue=Q>.03;for(let he=-3;he<=3&&ue;he++)he&&I+he>=0&&I+he<o&&Math.abs(P[(I+he)*t+W])>Q&&(ue=!1);ve[I*t+W]=ue?1:0}let ce=(I,W,Q,ue=!0)=>{let he=et[W]+st[W]+tt[W]+.05,se=et[Q]+st[Q]+tt[Q]+.05,Ie=Math.abs(et[W]/he-et[Q]/se)+Math.abs(st[W]/he-st[Q]/se)+Math.abs(tt[W]/he-tt[Q]/se),be=Math.min(Math.abs(A[W]-A[Q]),360-Math.abs(A[W]-A[Q])),Le=Math.max(1-q(.1,.25,Ie),(1-q(15,35,be))*q(.15,.3,Math.min(D[W],D[Q]))),Ke=Math.max(q(2,3,(Te[W]+.004)/(te[W]+.004))*q(.015,.04,M[W]+L[W])*q(.4,.55,M[W]/(M[W]+L[W]+1e-4)),1-q(.12,.25,u[W]));return Le*(ue?Ke:1)*(1-q(.82*u[Q]+.02,1.02*u[Q]+.05,u[W]))},pe=0,Ce=0;for(let I=Math.max(3,Math.round(o*Math.max(.25,Ge)));I<Math.round(.88*o);I++){let W=0;for(let ue=0;ue<t;ue++)(ve[(I-1)*t+ue]||ve[I*t+ue]||ve[(I+1)*t+ue])&&W++;if(W<.5*t)continue;let Q=0;for(let ue=I+1;ue<Math.min(o,2*I);ue++)for(let he=0;he<t;he++)Q+=ce(I,ue*t+he,(2*I-ue)*t+he);Q>Ce&&(Ce=Q,pe=I)}let Re=q(.05,.1,Ce/l);if(Re>0)for(let I=pe+1;I<Math.min(o,2*pe);I++)for(let W=0;W<t;W++){let Q=I*t+W;Ye[Q]=ce(pe,Q,(2*pe-I)*t+W)*Re,Vt[Q]=ce(pe,Q,(2*pe-I)*t+W,!1)*Re,E[Q]=Ye[Q]}Ue(E,v,t,o,1);for(let I=0;I<l;I++)Ye[I]=Math.max(Ye[I],E[I]),De[I]=Math.max(De[I],Ye[I])}let mt=w(De,b);for(let u=0;u<l;u++)De[u]*=q(.15,.35,mt[u]);let fn=w(De,n);for(let u=0;u<l;u++){De[u]*=1-.8*dt[u];let P=Math.min(Math.abs(A[u]-200),360-Math.abs(A[u]-200));kt[u]=q(.28,.45,D[u]*ie)*q(55,80,P)*(1-q(.3,.6,Vt[u]))}let Yt=w(kt,n);for(let u=0;u<l;u++)kt[u]=Math.max(kt[u]*(1-(1-q(.15,.3,Yt[u]))*q(.55,.7,O[u])*q(.5,.65,D[u])),1-x[u]),Wt[u]=Math.min(Math.max(Wt[u],.9*Vt[u]),Math.max(De[u],q(.25,.6,fn[u])))*(1-_e[u])*(1-kt[u]);Yr(De,Wt,t,o,.97);let Tt=a.take(qe),$e=Math.max(2,Math.round(.12*o));for(let u=0;u<t;u++){let P=0;for(let E=-$e;E<=$e;E++)P+=qe[Math.max(0,Math.min(o-1,E))*t+u];for(let E=0;E<o;E++)Tt[E*t+u]=P/(2*$e+1),P+=qe[Math.min(o-1,E+$e+1)*t+u]-qe[Math.max(0,E-$e)*t+u]}Ue(Tt,v,t,o,1);for(let u=0;u<l;u++)qe[u]=q(.2,.45,Tt[u])*q(.2,.5,qe[u]+.5*Tt[u])*(1-_e[u]);jr(_e,d,t,o,Math.max(2,Math.round(.04*c)),.002,a),jr(De,d,t,o,Math.max(2,Math.round(.04*c)),.002,a),jr(qe,d,t,o,Math.max(2,Math.round(.03*c)),.002,a),Ue(kt,v,t,o,1);for(let u=0;u<l;u++)_e[u]=q(.3,.7,_e[u])*x[u],qe[u]=q(.3,.7,qe[u])*x[u]*(1-_e[u]),De[u]=q(.3,.7,De[u])*(1-_e[u])*(1-qe[u])*(1-q(.15,.4,kt[u]));sr(_e,v,t,o,2),sr(De,v,t,o,2),sr(qe,v,t,o,1),Ue(_e,v,t,o,1),Ue(De,v,t,o,1),Ue(qe,v,t,o,1);let yt=1/Math.max(.02,xt(Ze,.97)),Pn=1/Math.max(.01,xt(j,.9)),Bt=xt(Xe,.97),pt=xt(Xe,.1),nt=q(.06,.25,Bt-pt),rt=a.take();for(let u=0;u<o;u++)for(let P=0;P<t;P++){let E=u*t+P,ve=(P+.5)/t,ce=(u+.5)/o,pe=Math.max(_e[E],De[E]),Ce=M[E]+L[E]+B[E],Re=.6*at(((M[E]+.6*L[E])/(Ce+.004)-.25)/.55)+.4*at((M[E]+L[E])/Me),I=q(.04,.35,Ce/Me)*(1-pe),W=.55*at((Xe[E]-pt)/Math.max(.05,Bt-pt))+.25*(1-at(j[E]*Pn))+.2*at(2*(ye[E]-N[E])+.3)*ie,Q=nt*q(.12,.35,X[E])*(.4+.6*Ae),ue=Ae*(ce<Ge?.45:.45+.55*q(0,1,(ce-Ge)/Math.max(.15,1-Ge)))+(1-Ae)*(.5+.4*(ce-.5)),he=M[E]/(M[E]+L[E]+1e-4),se=q(.2,.7,(M[E]+L[E])/Me)*(.35+.65*Ae)*(1-pe),Ie=1-at(1.5*Math.hypot(1.2*(ve-.5),ce-.52)),be=at(Ze[E]*yt)*(.55+.45*Ie),Le=.3*I,Ke=.25*Q,ct=.12+.45*Ae,de=.12*se,Ve=.35*(1-.4*Ae)*(1-pe);rt[E]=(Le*Re+Ke*(1-W)+ct*ue+de*at(1.6-1.6*he)+Ve*be+.04)/(Le+Ke+ct+de+Ve+.08)*(1-.85*_e[E])*(1-.45*De[E]*(1-Ae))}let dn=ba(e,t,o);if(dn.key!=="none")for(let u=0;u<l;u++)rt[u]=.7*dn.subject[u]+.3*rt[u];return Ue(rt,v,t,o,Math.max(1,Math.round(.03*c))),function(u,P,E,ve,ce,pe,Ce,Re,I){let W=ce*pe,Q=I.take(),ue=z=>(sn(z,Q,ce,pe,Ce),z),he=(z,St)=>{let Ot=I.take();for(let We=0;We<W;We++)Ot[We]=z[We]*St[We];return ue(Ot)},se=ue(I.take(P)),Ie=ue(I.take(E)),be=ue(I.take(ve)),Le=ue(I.take(u)),Ke=he(P,P),ct=he(P,E),de=he(P,ve),Ve=he(E,E),_n=he(E,ve),Mt=he(ve,ve),$t=he(P,u),Rt=he(E,u),Dn=he(ve,u),Kt=I.take(),At=I.take(),Qt=I.take(),mn=I.take();for(let z=0;z<W;z++){let St=$t[z]-se[z]*Le[z],Ot=Rt[z]-Ie[z]*Le[z],We=Dn[z]-be[z]*Le[z],Gt=Ke[z]-se[z]*se[z]+Re,Nt=ct[z]-se[z]*Ie[z],Qe=de[z]-se[z]*be[z],Ft=Ve[z]-Ie[z]*Ie[z]+Re,qt=_n[z]-Ie[z]*be[z],zt=Mt[z]-be[z]*be[z]+Re,Jt=Ft*zt-qt*qt,Zt=Qe*qt-Nt*zt,ut=Nt*qt-Qe*Ft,In=Gt*zt-Qe*Qe,Un=Nt*Qe-Gt*qt,Bn=Gt*Ft-Nt*Nt,pn=Gt*Jt+Nt*Zt+Qe*ut,gn=Math.abs(pn)>1e-12?1/pn:0;Kt[z]=(Jt*St+Zt*Ot+ut*We)*gn,At[z]=(Zt*St+In*Ot+Un*We)*gn,Qt[z]=(ut*St+Un*Ot+Bn*We)*gn,mn[z]=Le[z]-Kt[z]*se[z]-At[z]*Ie[z]-Qt[z]*be[z]}ue(Kt),ue(At),ue(Qt),ue(mn);for(let z=0;z<W;z++)u[z]=Kt[z]*P[z]+At[z]*E[z]+Qt[z]*ve[z]+mn[z]}(rt,N,me,ye,t,o,Math.max(2,Math.round(.07*c)),.004,a),{depth:rt,water:De,sky:_e,falls:qe}}function lr(e,r,t,o,a,l,c){if(r===l&&t===c)return e[a*l+o];let s=Math.max(0,Math.min(r-1,(o+.5)*r/l-.5)),f=Math.max(0,Math.min(t-1,(a+.5)*t/c-.5)),m=Math.min(r-2,Math.floor(s)),d=Math.min(t-2,Math.floor(f)),x=s-m,v=f-d;if(m<0||d<0)return e[Math.round(f)*r+Math.round(s)];let w=d*r+m,n=w+r;return(e[w]*(1-x)+e[w+1]*x)*(1-v)+(e[n]*(1-x)+e[n+1]*x)*v}var En=(e,r,t)=>{let o=Math.max(0,Math.min(1,(t-e)/(r-e)));return o*o*(3-2*o)},ki=class{constructor(e,r){this.base=40,this.mass=0,this.calm=0,this.drift=[0,0],this.fade=3,this.age=0,this.peak=0,this.front=0,this.live=!1,this.bins=new Uint32Array(64),this.spare=new Float32Array(0),this.cols=Math.max(3,0|e),this.rows=Math.max(3,0|r);let t=this.cols*this.rows;this.h=new Float32Array(t),this.p=new Float32Array(t),this.speed=new Float32Array(t).fill(1),this.damp=new Float32Array(t).fill(1),this.wall=new Float32Array(t),this.trace=new Float32Array(t)}clear(){this.h.fill(0),this.p.fill(0),this.trace.fill(0),this.live=!1,this.peak=0}drop(e,r,t=1,o=3){let{cols:a,rows:l,h:c,p:s}=this,f=Math.max(1,o),m=Math.ceil(3*f);for(let d=Math.max(1,Math.floor(r-m));d<Math.min(l-1,Math.ceil(r+m));d++)for(let x=Math.max(1,Math.floor(e-m));x<Math.min(a-1,Math.ceil(e+m));x++){let v=x-e,w=d-r,n=(v*v+w*w)/(f*f),b=t*(1-n)*Math.exp(-n),H=d*a+x;c[H]+=b,s[H]+=b}this.age=0,this.live=!0,this.peak=Math.max(this.peak,t),this.front=Math.max(this.front,t)}step(e,r=1){if(!(this.live&&e>0))return this.live;e=Math.min(.05,e),this.age+=e;let{cols:t,rows:o,speed:a,damp:l,wall:c,trace:s}=this,f=Math.max(0,this.base*r),m=0;for(let N=0;N<a.length;N++)a[N]>m&&(m=a[N]);let d=Math.max(1,Math.min(8,Math.ceil(f*e*Math.sqrt(m)/.6))),x=this.calm,v=e/d,w=f*v*(f*v),n=this.mass*v*v,b=this.h,H=this.p;for(let N=0;N<d;N++){for(let ye=1;ye<o-1;ye++)for(let A=1,D=ye*t+1;A<t-1;A++,D++){let O=b[D],Z=b[D-1]+b[D+1]+b[D-t]+b[D+t]-4*O,ie=s[D],Be=ie>.02?Math.max(0,1-Math.abs(O)/ie):0,ge=x*Be*Be*v,Ge=1-Math.min(.5,l[D]*v+ge);H[D]=(O+(O-H[D])*Ge+w*a[D]*Z-n*O)*(1-c[D])*(1-Math.min(.5,.5*ge))}let me=b;b=H,H=me}this.h=b,this.p=H;let F=this.drift[0]*e,X=this.drift[1]*e;(F||X)&&(this.carry(b,F,X),this.carry(H,F,X));for(let N=0;N<t;N++)b[N]=.5*b[t+N],b[(o-1)*t+N]=.5*b[(o-2)*t+N];for(let N=0;N<o;N++)b[N*t]=.5*b[N*t+1],b[N*t+t-1]=.5*b[N*t+t-2];let oe=Math.exp(-e*this.fade),M=0;for(let N=0;N<b.length;N++){let me=Math.abs(b[N]);me>M&&(M=me);let ye=s[N]*oe;s[N]=me>=ye?me:ye<1e-4?0:ye}this.peak=M;let L=this.bins.fill(0),B=.05*M,te=0;for(let N=0;N<b.length;N++)b[N]>B&&(L[Math.min(63,b[N]/M*64|0)]++,te++);let Te=0,Me=63;for(;Me>0&&(Te+=L[Me],!(Te>=.08*te));Me--);return this.front=Math.max(.15*M,(Me+1)/64*M),!(M<.004)||(this.clear(),!1)}carry(e,r,t){let{cols:o,rows:a}=this;this.spare.length!==e.length&&(this.spare=new Float32Array(e.length));let l=this.spare;for(let c=0,s=0;c<a;c++){let f=Math.min(a-1.001,Math.max(0,c-t)),m=0|f,d=f-m;for(let x=0;x<o;x++,s++){let v=Math.min(o-1.001,Math.max(0,x-r)),w=0|v,n=v-w,b=m*o+w;l[s]=(e[b]*(1-n)+e[b+1]*n)*(1-d)+(e[b+o]*(1-n)+e[b+o+1]*n)*d}}e.set(l)}slope(e,r){let{h:t,cols:o}=this,a=t.length;return r[0]=.5*(t[Math.min(a-1,e+1)]-t[Math.max(0,e-1)]),r[1]=.5*(t[Math.min(a-1,e+o)]-t[Math.max(0,e-o)]),r}};function aa(e,r,t,o){let a=new Float32Array(e.length);for(let l=0;l<2;l++){let c=l?a:e,s=l?e:a;for(let f=0;f<t;f++)for(let m=0;m<r;m++){let d=0,x=0;for(let v=-o;v<=o;v++){let w=l?m:m+v,n=l?f+v:f;w<0||n<0||w>=r||n>=t||(d+=c[n*r+w],x++)}s[f*r+m]=d/x}}}var cr,Ti=["none","flow","orb","drift","swell","caustics","contour","aurora","ripple","halo","interference","mesh","cascade","constellation"],mr=["glyph","dot","pixel","mosaic","lego","voxel","disco","dither","hex","led","cmyk","stipple","engraving","crosshatch","woodblock","risograph","pointillism","inlay","tick","bayer"],Ri=[{value:"fluid",label:"Fluid",description:"An ink-in-water wake that bends the image and swirls the characters."},{value:"lantern",label:"Lantern",description:"A soft light follows the pointer and lifts the characters it passes, without distortion."},{value:"trail",label:"Trail",description:"The Asciify Trail: in the wake, sparse characters fill in and dense ones open up, then settle. No distortion."},{value:"loupe",label:"Loupe",description:"A glass loupe glides after the pointer and magnifies the characters it covers."},{value:"reveal",label:"Reveal",description:"Under a soft spotlight the characters take the source image's own colours. Best over a photo or video in one ink."},{value:"none",label:"Off",description:"The field stays still under the pointer."}],Ai={radius:.13,strength:.5,trail:.45,follow:12},Si={strength:.55,radius:.45},Pt={radius:.075,force:1,dissipation:1.6,refraction:.03,glow:.55,resolution:128,curl:24},Fi={charset:" .,:-=+*#%@",cellSize:12,cellAspect:1,cellFit:"pixel",font:'ui-monospace, "SF Mono", Menlo, Consolas, monospace',fontWeight:500,glyphScale:.8,mark:"glyph",dotScale:.9,markAngle:-35,accents:0,shuffle:0,sample:"area",linePitch:.5,lineWeight:1,sparkle:0,textRepeat:"flow",glyphOrder:"tone",color:"ink",ink:"#f3ba32",highlight:"auto",background:"transparent",brightness:0,contrast:1,gamma:1,invert:!1,levels:"auto",blend:"auto",saturation:1.1,ramp:[],shade:.5,backdrop:0,fit:"cover",focus:{x:.5,y:.5},vignette:0,drift:0,scene:"flow",scale:1,clear:!1,speed:1,hover:"fluid",fluid:Pt,lantern:Ai,trail:Si,scope:"all",tap:"surface",maxPixelRatio:2,respectReducedMotion:!0},re=(e,r,t,o)=>typeof e=="number"&&Number.isFinite(e)?Math.min(t,Math.max(r,e)):o,hr=(e,r)=>typeof e=="string"&&/^#([\da-f]{3}|[\da-f]{6})$/i.test(e.trim())?e.trim().toLowerCase():r,ia=/^[\u0020-\u007e\u00a0-\u02ff\u0370-\u0482\u048a-\u052f\u2010-\u20cf\u2100-\u2bff]*$/;function Dt(e){if(!ia.test(e)&&cr===void 0){let r=Intl.Segmenter;cr=r?new r(void 0,{granularity:"grapheme"}):null}return(cr&&!ia.test(e)?Array.from(cr.segment(e),r=>r.segment):Array.from(e)).filter(r=>r!==`
`&&r!=="\r"&&r!=="	").slice(0,256)}function Ci(e){let r=Dt(e).filter(t=>t.trim());return r.length>0&&2*r.filter(wa).length>r.length}var Li=(e,r,t)=>{let o=mr.includes(e)?e:r;return(o==="glyph"||o==="inlay")&&Ci(t)},Pi=(e,r)=>{if(!Array.isArray(e))return r;let t=e.map(o=>hr(o,"")).filter(Boolean).slice(0,6);return t.length>=2?t:[]};function Kr(e={},r=Fi){let t=typeof e.charset=="string"&&Dt(e.charset).length>=2?e.charset:r.charset,o=r.fluid||Pt,a=e.fluid===void 0?r.fluid:e.fluid,l=a!==!1&&(()=>{let x=a!==!0&&a?{...o,...a}:o;return{radius:re(x.radius,.005,.5,Pt.radius),force:re(x.force,0,8,Pt.force),dissipation:re(x.dissipation,.05,20,Pt.dissipation),refraction:re(x.refraction,0,.5,Pt.refraction),glow:re(x.glow,0,2,Pt.glow),resolution:Math.round(re(x.resolution,16,512,Pt.resolution)),curl:re(x.curl,0,80,Pt.curl)}})(),c=Ti.includes(e.scene)?e.scene:r.scene,s=!!e.clear&&typeof e.clear=="object"&&("element"in e.clear||"nodeType"in e.clear||"rects"in e.clear),f=e.clear===void 0||s?r.clear:e.clear,m=!!f&&{x:re(f.x,-.5,1.5,.25),y:re(f.y,-.5,1.5,.3),width:re(f.width,0,2,.5),height:re(f.height,0,2,.4),feather:re(f.feather,.005,1,.12),shape:f.shape==="rect"?"rect":"ellipse"};return{charset:t,cellSize:re(e.cellSize,1,96,r.cellSize),cellAspect:Li(e.mark,r.mark,t)?Math.max(1,re(e.cellAspect,.3,2,r.cellAspect)):re(e.cellAspect,.3,2,r.cellAspect),cellFit:e.cellFit==="fill"||e.cellFit==="pixel"?e.cellFit:r.cellFit,font:typeof e.font=="string"&&e.font.trim()?e.font:r.font,fontWeight:Math.round(re(e.fontWeight,100,900,r.fontWeight)),glyphScale:re(e.glyphScale,.3,1.6,r.glyphScale),mark:mr.includes(e.mark)?e.mark:r.mark,dotScale:re(e.dotScale,.1,1.4,r.dotScale),markAngle:re(e.markAngle,-360,360,r.markAngle),accents:re(e.accents,0,.3,r.accents),shuffle:re(e.shuffle,0,4,r.shuffle),sample:e.sample==="point"||e.sample==="area"?e.sample:r.sample,linePitch:re(e.linePitch,.2,4,r.linePitch),lineWeight:re(e.lineWeight,.2,3,r.lineWeight),sparkle:re(e.sparkle,0,.05,r.sparkle),textRepeat:e.textRepeat==="row"||e.textRepeat==="flow"?e.textRepeat:r.textRepeat,glyphOrder:e.glyphOrder==="text"||e.glyphOrder==="tone"||e.glyphOrder==="scatter"?e.glyphOrder:r.glyphOrder,color:e.color==="source"||e.color==="ink"?e.color:r.color,ink:hr(e.ink,r.ink),highlight:e.highlight==="auto"?"auto":hr(e.highlight,r.highlight),ramp:Pi(e.ramp,r.ramp),background:e.background==="transparent"?"transparent":hr(e.background,r.background),brightness:re(e.brightness,-1,1,r.brightness),contrast:re(e.contrast,0,4,r.contrast),gamma:re(e.gamma,.2,5,r.gamma),invert:typeof e.invert=="boolean"?e.invert:r.invert,levels:e.levels==="none"||e.levels==="auto"?e.levels:r.levels,blend:e.blend==="auto"||e.blend==="coarse"||e.blend==="on"||e.blend==="off"?e.blend:r.blend,saturation:re(e.saturation,0,3,r.saturation),shade:re(e.shade,0,1,r.shade),backdrop:re(e.backdrop,0,1,r.backdrop),fit:e.fit==="contain"||e.fit==="cover"?e.fit:r.fit,focus:{x:re(e.focus?.x,0,1,r.focus.x),y:re(e.focus?.y,0,1,r.focus.y)},vignette:re(e.vignette,0,1,r.vignette),drift:re(e.drift,0,2,r.drift),scene:c,scale:re(e.scale,.2,6,r.scale),clear:m,speed:re(e.speed,0,5,r.speed),hover:Ri.some(x=>x.value===e.hover)?e.hover:r.hover,fluid:l,lantern:{radius:re(e.lantern?.radius,.02,.6,r.lantern.radius),strength:re(e.lantern?.strength,0,1.5,r.lantern.strength),trail:re(e.lantern?.trail,0,3,r.lantern.trail),follow:re(e.lantern?.follow,1,60,r.lantern.follow)},trail:{strength:re(e.trail?.strength,0,1,r.trail.strength),radius:re(e.trail?.radius,.1,1,r.trail.radius)},scope:e.scope===void 0?r.scope:(d=e.scope,d==="subject"||d==="outside"?d:"all"),tap:e.tap==="ring"||e.tap==="none"||e.tap==="surface"?e.tap:r.tap,maxPixelRatio:re(e.maxPixelRatio,.5,4,r.maxPixelRatio),respectReducedMotion:typeof e.respectReducedMotion=="boolean"?e.respectReducedMotion:r.respectReducedMotion};var d}function sa(e,r,t,o,a,l={x:.5,y:.5}){if(!(e>0&&r>0&&t>0&&o>0))return{scale:[1,1],offset:[0,0]};let c=e/r,s=t/o,f=s>c,m=a==="cover"?f?[c/s,1]:[1,s/c]:f?[1,s/c]:[c/s,1];return{scale:m,offset:a==="cover"?[(1-m[0])*l.x,(1-m[1])*l.y]:[.5*(1-m[0]),.5*(1-m[1])]}}function Qr(e,r,t,o){let a=Math.max(2,Math.round(e*t)),l=Math.max(2,Math.round(a*r)),c=Math.min(16,Math.max(1,o)),s=Math.ceil(o/c);return{width:l,height:a,columns:c,rows:s,atlasWidth:c*l,atlasHeight:s*a}}function ur(e){let r=e.replace("#",""),t=r.length===3?r.split("").map(a=>a+a).join(""):r,o=Number.parseInt(t,16);return Number.isFinite(o)&&t.length===6?[(o>>16&255)/255,(o>>8&255)/255,(255&o)/255]:[0,0,0]}function _i(e){let r=new Uint32Array(256),t=0;for(let c=0;c+3<e.length;c+=4)e[c+3]<8||(r[Math.round(.2126*e[c]+.7152*e[c+1]+.0722*e[c+2])]++,t++);if(!t)return[0,1];let o=c=>{let s=0;for(let f=0;f<256;f++)if(s+=r[f],s>=t*c)return f/255;return 1},a=o(.02),l=o(.98);return l-a<.08?[0,1]:[a,l]}var Hn=e=>e.hover!=="fluid"||e.fluid?e.hover:"none";function Di(e,r,t=24,o=.12,a="ellipse"){return e.width>0&&e.height>0&&{x:(r.left-t-e.left)/e.width,y:(r.top-t-e.top)/e.height,width:(r.width+2*t)/e.width,height:(r.height+2*t)/e.height,feather:o,shape:a}}var an,Ii=/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i,la=/swiftshader|llvmpipe|softpipe|software|basic render/i;function Ui(){if(an)return an;if(typeof document>"u"||globalThis.WebGL2RenderingContext===void 0)return an="none";try{let e=no();if(e)return an=la.test(e.renderer)?"software":"gpu";let r=document.createElement("canvas").getContext("webgl2");if(!r)return an="none";let t=r.getExtension("WEBGL_debug_renderer_info"),o=String(r.getParameter(t?t.UNMASKED_RENDERER_WEBGL:r.RENDERER)??"");return r.getExtension("WEBGL_lose_context")?.loseContext(),an=la.test(o)?"software":"gpu"}catch{return an="none"}}var ro=(e,r)=>`${e.fontWeight} ${Math.max(1,r.height*e.glyphScale)}px ${e.font}`,Ea=(e,r)=>`${Dt(e.charset).join("")}\0${ro(e,r)}\0${r.width}x${r.height}x${r.columns}`;function ka(e,r,t,o){let a=Math.min(globalThis.devicePixelRatio||1,e.maxPixelRatio,Math.sqrt(8294400/Math.max(1,r*t)));return o<1&&a>1?Math.max(1,a*o):a}function Ta(e,r,t){let o=Dt(e.charset),a=document.createElement("canvas");a.width=r.atlasWidth,a.height=r.atlasHeight;let l=a.getContext("2d");l.fillStyle="#fff",l.textAlign="center",l.textBaseline="alphabetic";let c=ro(e,r),s=Math.max(1,r.height*e.glyphScale),f=`${e.fontWeight} ${s}px "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", YuGothic, "Noto Sans JP", "Noto Sans CJK JP", Meiryo, sans-serif, ${e.font}`;l.font=c;let m=l.measureText("M"),d=m.actualBoundingBoxAscent||r.height*e.glyphScale*.7,x=m.actualBoundingBoxDescent||0,v=(r.height+d-x)/2;o.forEach((b,H)=>{let F=H%r.columns*r.width+r.width/2,X=Math.floor(H/r.columns)*r.height+v,oe=wa(b);if(l.save(),l.beginPath(),l.rect(F-r.width/2,X-v,r.width,r.height),l.clip(),oe){l.font=f;let M=l.measureText(b),L=Math.max(M.width,(M.actualBoundingBoxLeft||0)+(M.actualBoundingBoxRight||0)),B=(M.actualBoundingBoxAscent||.88*s)+(M.actualBoundingBoxDescent||.12*s),te=Math.min(1,.94*r.width/Math.max(1,L),.94*r.height/Math.max(1,B));l.translate(F,Math.floor(H/r.columns)*r.height+r.height/2),l.scale(te,te),l.translate(((M.actualBoundingBoxLeft||0)-(M.actualBoundingBoxRight||0))/2,((M.actualBoundingBoxAscent||.88*s)-(M.actualBoundingBoxDescent||.12*s))/2),l.fillText(b,0,0),l.font=c}else{let M=l.measureText(b).width;l.translate(F,X),M>.96*r.width&&l.scale(.96*r.width/M,1),l.fillText(b,0,0)}l.restore()});let w=!0,n=document.fonts;try{w=!n?.check||n.check(c,o.join(""))}catch{}return t&&queueMicrotask(()=>{a.width=a.height=1}),{image:a,final:w}}var ca=()=>{};function Ra(e,r={}){if(typeof document>"u"||e.ownerDocument!==document)return!1;let t=e.clientWidth,o=e.clientHeight;if(!t||!o)return!1;let a=no();if(!a||a.lost)return!1;let{clear:l,source:c,interactionTarget:s,onError:f,label:m,...d}=r,x=Kr(d),v=Qr(x.cellSize,x.cellAspect,ka(x,t,o,a.scale),Dt(x.charset).length),w=Ea(x,v);if(a.hasAtlas(w))return!1;try{a.releaseAtlas(a.atlas(w,()=>Ta(x,v,!0),ca),ca)}catch{return!1}return!0}function Aa(e={}){let r=Ui();return r==="gpu"||r==="software"&&!!e.allowSoftware}function Sa(e,r={}){let t=i=>typeof HTMLElement<"u"&&i instanceof HTMLElement,o=i=>{let p=i.clear;return a(p)?{element:null,rest:{...i,clear:!1}}:t(p)?{element:{element:p},rest:{...i,clear:void 0}}:p&&typeof p=="object"&&t(p.element)?{element:p,rest:{...i,clear:void 0}}:{element:null,rest:i}},a=i=>!!i&&typeof i=="object"&&"rects"in i,l=o(r).element,c=a(r.clear)?r.clear:null,s=Kr(o(r).rest),f=r.onError,m=e.ownerDocument,d=m&&typeof document<"u"&&m!==document?null:no(),x=d?e.getContext("2d",{alpha:!0}):null,v=!(!d||!x),w=v?d.gl:e.getContext("webgl2",{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,powerPreference:"high-performance"});if(!w)throw new Error("WebGL2 is not available for the glyph field.");let n=w;v&&(i=>{ya.add(i)})(e),e.setAttribute("role","img"),e.setAttribute("aria-label",r.label??"ASCII artwork"),e.dataset.renderer="glyph-field";let b=!1,H=v?null:n.getExtension("KHR_parallel_shader_compile"),F,X,oe=null,M=null,L=null,B=null,te=null,Te=[],Me=[],N=null,me=!1,ye=null,A=null,D=[],O=0,Z=0,ie=1,Be=0,ge=Qr(s.cellSize,s.cellAspect,1,2),Ge=2,Ne=0,Ae=0,Xe=0,j=null,Ze=!1,it=null,ht=0,ft=0,et=0,st=null,tt=0,Cn=0,un=0,hn=!0,_e=0,dt=[0,1],Ln=-1/0,De=-1/0,Wt=!1,kt=(()=>{let i=typeof navigator>"u"?void 0:navigator;return 1e3/(i&&(i.hardwareConcurrency>0&&i.hardwareConcurrency<=2||i.deviceMemory&&i.deviceMemory<=2||i.connection?.saveData)?30:60)-2})(),qe=new Float32Array(16),Ye=!1,Vt=0,jt=0,we=!0,lt=!1,mt=!1,fn=!1,Yt=!1,Tt=!0,$e=null,yt=null,Pn=1/60,Bt=0,pt=0,nt=[],rt=new Float32Array(16),dn=()=>{if(!l)return;let{element:i,padding:p=32,feather:g=.16,shape:h="rect"}=l,k=Di(e.getBoundingClientRect(),i.getBoundingClientRect(),p,g,h),T=s.clear;JSON.stringify(T)!==JSON.stringify(k)&&(s={...s,clear:k},we=!0)},u=null,P=new Uint8Array(0),E=0,ve=0,ce=!1,pe=null,Ce=new Float64Array(0),Re=!0,I=()=>{if(!c)return void(ce&&(ce=!1,we=!0));let i=c.rects,p=typeof i=="function"?i():i;if(p===pe&&!Re)return;pe=p;let g=e.getBoundingClientRect(),[h,k]=function(y,S,_=256){let Y=Math.min(.16666666666666666,_/Math.max(1,y,S));return[Math.max(2,Math.round(y*Y)),Math.max(2,Math.round(S*Y))]}(g.width,g.height),T=new Float64Array(4*p.length+6);T[0]=g.left,T[1]=g.top,T[2]=g.width,T[3]=g.height,T[4]=c.padding??8,T[5]=c.softness??28,p.forEach((y,S)=>{T[6+4*S]=y.left,T[7+4*S]=y.top,T[8+4*S]=y.width,T[9+4*S]=y.height});let G=!Re&&T.length===Ce.length&&T.every((y,S)=>y===Ce[S]);Re=!1,G&&ce||(Ce=T,P=function(y,S,_,Y,R=8,V=28,ae=new Uint8Array(_*Y)){let $=_*Y;if(ae.length!==$&&(ae=new Uint8Array($)),ae.fill(0),!(S.width>0&&S.height>0&&y.length))return ae;let J=_/S.width,K=Y/S.height,le=Math.max(0,Math.round(V/2.56*J)),U=R+.5*V;for(let ne of y){if(!(ne.width>0&&ne.height>0))continue;let Pe=Math.max(0,Math.round((ne.left-U-S.left)*J)),Oe=Math.min(_,Math.round((ne.left+ne.width+U-S.left)*J)),Fe=Math.max(0,Math.round((ne.top-U-S.top)*K)),ke=Math.min(Y,Math.round((ne.top+ne.height+U-S.top)*K));for(let ze=Fe;ze<ke;ze++)ae.fill(255,(Y-1-ze)*_+Pe,(Y-1-ze)*_+Math.max(Pe,Oe))}if(!le)return ae;let fe=new Float32Array(Math.max(_,Y)),C=new Float32Array(Math.max(_,Y)+1),Ee=(ne,Pe,Oe)=>{for(let Fe=0;Fe<3;Fe++){for(let ke=0;ke<ne;ke++)fe[ke]=ae[Oe+ke*Pe];C[0]=0;for(let ke=0;ke<ne;ke++)C[ke+1]=C[ke]+fe[ke];for(let ke=0;ke<ne;ke++){let ze=Math.max(0,ke-le),gt=Math.min(ne,ke+le+1);ae[Oe+ke*Pe]=Math.round((C[gt]-C[ze])/(gt-ze))}}};for(let ne=0;ne<Y;ne++)Ee(_,1,ne*_);for(let ne=0;ne<_;ne++)Ee(Y,_,ne);return ae}(p,g,h,k,T[4],T[5],P),mt||(u??(u=ut(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,u),n.pixelStorei(n.UNPACK_ALIGNMENT,1),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),h!==E||k!==ve?n.texImage2D(n.TEXTURE_2D,0,n.R8,h,k,0,n.RED,n.UNSIGNED_BYTE,P):n.texSubImage2D(n.TEXTURE_2D,0,0,0,h,k,n.RED,n.UNSIGNED_BYTE,P),n.pixelStorei(n.UNPACK_ALIGNMENT,4),E=h,ve=k,ce=!0,we=!0))},W=()=>{we=!0,Se()},Q=!1,ue=()=>{let i=!!c&&typeof c.rects=="function"&&typeof window<"u"&&typeof window.addEventListener=="function";i!==Q&&(Q=i,i?window.addEventListener("scroll",W,{passive:!0,capture:!0}):window.removeEventListener("scroll",W,{capture:!0}))},he=i=>i==="lantern"||i==="loupe"||i==="reveal",se={target:null,at:null,strength:0,trail:[]},Ie=new Float32Array(36),be=null,Le=null,Ke=!1,ct=()=>{if(!O||!Z)return null;let i=O/Z,p=Math.round(i>=1?128:128*i),g=Math.round(i>=1?128/i:128);return be&&be.width===p&&be.height===g||(be=new wi(p,g),Le||(Le=ut(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,Le),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,p,g,0,n.RGBA,n.UNSIGNED_BYTE,be.pixels),Ke=!0),be},de=null,Ve=null,_n=new Uint8Array(0),Mt=!1,$t=null,Rt=null,Dn=-1,Kt=[-.5,-.8],At=[0,0],Qt=()=>{if(de&&j)try{if(Rt??(Rt=document.createElement("canvas").getContext("2d",{willReadFrequently:!0})),!Rt)return;let i=j instanceof HTMLVideoElement,p=i?de.cols>>1:de.cols,g=i?de.rows>>1:de.rows,h=Rt.canvas;h.width!==p||h.height!==g?(h.width=p,h.height=g):Rt.clearRect(0,0,p,g);let k=ht||1,T=ft||1;Rt.drawImage(j,wt.offset[0]*k,wt.offset[1]*T,wt.scale[0]*k,wt.scale[1]*T,0,0,p,g),$t=function(G,y,S,_,Y=G){let R=y*S,V=_?.length===R*zn?_:new Float32Array(R*zn);if(!R)return V;let ae=Math.min(y,S),$=new Float32Array(R),J=new Float32Array(R),K=new Float32Array(R),le=new Float32Array(R),U=new Float32Array(R),fe=new Float32Array(R);for(let ee=0;ee<R;ee++){let xe=G[4*ee+3]/255;$[ee]=(.299*G[4*ee]+.587*G[4*ee+1]+.114*G[4*ee+2])/255*xe}J.set($),Ue(J,fe,y,S,Math.max(1,Math.round(.012*ae))),K.set($),Ue(K,fe,y,S,Math.max(1,Math.round(.03*ae)));for(let ee=0;ee<R;ee++){le[ee]=Math.abs($[ee]-J[ee]);let xe=Math.max(0,$[ee]-.55)/.45;U[ee]=xe*xe}Ue(le,fe,y,S,Math.max(1,Math.round(.02*ae)));let C=1/Math.max(.02,xt(le,.95));Ue(U,fe,y,S,Math.max(1,Math.round(.05*ae)));let Ee=1/Math.max(.03,xt(U,.98)),ne=Math.max(1,Math.ceil(Math.sqrt(R/12e3))),Pe=Math.max(1,Math.floor(y/ne)),Oe=Math.max(1,Math.floor(S/ne)),Fe=Pe*Oe,ke=G,ze=Y;if(ne>1){let ee=new Uint8ClampedArray(4*Fe),xe=Y===G?ee:new Uint8ClampedArray(4*Fe);for(let Je=0;Je<Oe;Je++)for(let He=0;He<Pe;He++){let vt=[0,0,0,0,0,0,0];for(let ot=Je*ne;ot<(Je+1)*ne;ot++)for(let zr=He*ne;zr<(He+1)*ne;zr++){let Qo=4*(ot*y+zr);for(let Lt=0;Lt<4;Lt++)vt[Lt]+=G[Qo+Lt];if(xe!==ee)for(let Lt=0;Lt<3;Lt++)vt[4+Lt]+=Y[Qo+Lt]}let Et=4*(Je*Pe+He),Ko=ne*ne;for(let ot=0;ot<4;ot++)ee[Et+ot]=vt[ot]/Ko;if(xe!==ee){for(let ot=0;ot<3;ot++)xe[Et+ot]=vt[4+ot]/Ko;xe[Et+3]=ee[Et+3]}}ke=ee,ze=xe}ir?.n!==Fe&&(ir=new bi(Fe)),ir.reset();let{depth:gt,water:bt,sky:rn,falls:on}=Ei(ke,ze,Pe,Oe,ir),xn=xt(gt,.03),yn=xt(gt,.97),qr=Math.max(.05,yn-xn),Mn=0,wn=0,Ct=0,tr=new Float32Array(R);for(let ee=0;ee<S;ee++)for(let xe=0;xe<y;xe++){let Je=ee*y+xe,He=Je*zn,vt=at((lr(gt,Pe,Oe,xe,ee,y,S)-xn)/qr);V[He+1]=vt,V[He+8]=at(lr(bt,Pe,Oe,xe,ee,y,S)),V[He+9]=at(lr(rn,Pe,Oe,xe,ee,y,S)),V[He+10]=at(lr(on,Pe,Oe,xe,ee,y,S));let Et=vt*vt*vt*(.25+$[Je]);Mn+=(xe+.5)/y*Et,wn+=(ee+.5)/S*Et,Ct+=Et,tr[Je]=Math.hypot(K[ee*y+Math.min(y-1,xe+1)]-K[ee*y+Math.max(0,xe-1)],K[Math.min(S-1,ee+1)*y+xe]-K[Math.max(0,ee-1)*y+xe])}Mn=Ct>0?Math.max(.3,Math.min(.7,Mn/Ct)):.5,wn=Ct>0?Math.max(.3,Math.min(.7,wn/Ct)):.5;let Gn=1/Math.max(.004,xt(tr,.97));for(let ee=0;ee<S;ee++)for(let xe=0;xe<y;xe++){let Je=ee*y+xe,He=Je*zn,vt=(K[ee*y+Math.min(y-1,xe+1)]-K[ee*y+Math.max(0,xe-1)])*Gn,Et=(K[Math.min(S-1,ee+1)*y+xe]-K[Math.max(0,ee-1)*y+xe])*Gn;V[He]=K[Je],V[He+2]=Math.min(1,U[Je]*Ee),V[He+3]=Math.min(1,le[Je]*C),V[He+4]=Math.max(-1,Math.min(1,-vt)),V[He+5]=Math.max(-1,Math.min(1,-Et)),V[He+6]=Mn,V[He+7]=wn}return V}(Rt.getImageData(0,0,p,g).data,p,g,$t),At[0]=p,At[1]=g,function(G,y,S=[-.5,-.8],_=G.cols,Y=G.rows){let{cols:R,rows:V,speed:ae,damp:$,wall:J}=G,K=zn;if(y.length!==_*Y*K)return S;let le=0,U=0,fe=0;for(let C=0,Ee=0;C<V;C++){let ne=Math.min(Y-1,C*Y/V|0);for(let Pe=0;Pe<R;Pe++,Ee++){let Oe=Math.min(_-1,Pe*_/R|0),Fe=(ne*_+Oe)*K,ke=y[Fe+3],ze=y[Fe+8],gt=y[Fe+9],bt=y[Fe+2],rn=y[Fe+1],on=Oe<_-1?K:0,xn=Oe>0?-K:0,yn=ne<Y-1?_*K:0,qr=ne>0?-_*K:0,Mn=Math.hypot(y[Fe+1+on]-y[Fe+1+xn],y[Fe+1+yn]-y[Fe+1+qr]),wn=Math.hypot(y[Fe+4],y[Fe+5]),Ct=Math.max(ze,.9*gt),tr=1-En(.2,.8,ke),Gn=Math.max(.12,Math.max(Ct,.2+.65*tr)*(1-.45*En(.55,.95,rn)*(1-ze)));ae[Ee]=Gn*Gn;let ee=Math.max(0,1-Ct);$[Ee]=.9*ze+1.6*gt*(1-ze)+ee*(1.4+6.5*En(.25,.9,ke)),J[Ee]=Math.min(.4,.35*En(.12,.35,Mn)*(1-.6*ze)+.1*En(.6,1,wn)*(1-Ct)),le+=(Pe/(R-1)-.5)*bt,U+=(C/(V-1)-.5)*bt,fe+=bt}}if(aa(ae,R,V,2),aa($,R,V,1),fe>.5){let C=Math.hypot(le,U);C/fe>.02&&(S[0]=le/C,S[1]=U/C)}}(de,$t,Kt,p,g)}catch{}},mn=(i,p,g)=>{if(!O||!Z)return;let h=O/Z,k=Math.round(h>=1?128:128*h),T=Math.round(h>=1?128/h:128);de&&de.cols===k&&de.rows===T||(de=new ki(k,T),$t=null,_n=new Uint8Array(k*T*4),Ve??(Ve=ut(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,Ve),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,k,T,0,n.RGBA,n.UNSIGNED_BYTE,null)),de.base=1.1*Math.min(k,T),de.mass=0,de.calm=7,de.fade=1.6,Qt(),Dn=un,de.drop(i*(k-1),p*(T-1),g,2.2),Se()},z=i=>{if(!de?.live||!Ve)return!!Mt&&(Mt=!1,!0);j instanceof HTMLVideoElement&&Dn!==un&&(Qt(),Dn=un),de.step(i,.45+.55*Math.exp(-de.age/.7));let p=Math.min(1,Math.exp(-(de.age-.9)/.5));return p<.02?(de.clear(),Mt=!1,!0):(function(g,h,k,T,G=1,y=g.cols,S=g.rows){let{cols:_,rows:Y,h:R,trace:V}=g,ae=G/Math.max(.01,g.front),$=k[0],J=k[1],K=h.length===y*S*11;for(let le=0,U=0;le<Y;le++){let fe=Math.min(S-1,le*S/Y|0);for(let C=0;C<_;C++,U++){let Ee=R[U]*ae,ne=11*(fe*y+Math.min(y-1,C*y/_|0)),Pe=K?h[ne+9]:0,Oe=K?Math.max(h[ne+8],.75*(1-En(.1,.45,h[ne+3]))*(1-Pe)):0,Fe=Math.max(0,1-Math.max(Oe,Pe)),ke=.5*(R[C<_-1?U+1:U]-R[C>0?U-1:U])*ae,ze=.5*(R[le<Y-1?U+_:U]-R[le>0?U-_:U])*ae,gt=(6*-ke+(K?.35*h[ne+4]:0))*$+(6*-ze+(K?.35*h[ne+5]:0))*J,bt=Math.max(-1,Math.min(1,gt)),rn=Ee>0?Ee:.45*Ee,on=Oe*(.8*rn+.4*bt*Math.min(1,4*Math.abs(Ee)))+Pe*(.3*Math.min(1,V[U]*ae)+.15*rn)+Fe*(.55*rn+.25*bt*Math.min(1,4*Math.abs(Ee))),xn=Oe*Math.max(0,bt)**3*Math.min(1,3*Math.max(0,Ee))*.9+Fe*Math.max(0,bt)**4*Math.min(1,3*Math.max(0,Ee))*.25;on=Math.max(-1,Math.min(1,on));let yn=Math.round(32767*on+32768);T[4*U]=yn>>>8,T[4*U+1]=255&yn,T[4*U+2]=Math.round(255*Math.min(1,xn)),T[4*U+3]=255}}}(de,$t??new Float32Array(0),Kt,_n,p,At[0],At[1]),n.bindTexture(n.TEXTURE_2D,Ve),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.texSubImage2D(n.TEXTURE_2D,0,0,0,de.cols,de.rows,n.RGBA,n.UNSIGNED_BYTE,_n),Mt=!0,!0)},St=0,Ot=typeof matchMedia=="function"?matchMedia("(prefers-reduced-motion: reduce)"):null,We=()=>s.respectReducedMotion&&!!Ot?.matches,Gt,Nt=new Promise(i=>{Gt=i}),Qe=!0,Ft=i=>f?.(i instanceof Error?i:new Error(String(i))),qt=(i,p)=>{let g=n.createShader(i);return D.push(g),n.shaderSource(g,p),n.compileShader(g),g},zt=i=>{if(v)return d.program(i);A??(A=qt(n.VERTEX_SHADER,`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`));let p=n.createProgram(),g=qt(n.FRAGMENT_SHADER,i);return n.attachShader(p,A),n.attachShader(p,g),n.linkProgram(p),{program:p,locations:null,fragment:g}},Jt=(i,p=!1)=>{if(i.locations)return!0;if(v)return d.linked(i,p);let{program:g,fragment:h}=i;if(!p&&H&&!n.getProgramParameter(g,H.COMPLETION_STATUS_KHR))return!1;if(!n.getProgramParameter(g,n.LINK_STATUS)){if(n.isContextLost())return!1;throw new Error(n.getShaderInfoLog(h)||n.getProgramInfoLog(g)||"Glyph field program failed to link.")}let k={};for(let T=n.getProgramParameter(g,n.ACTIVE_UNIFORMS)-1;T>=0;T--){let G=n.getActiveUniform(g,T).name.replace(/\[0\]$/,"");k[G]=n.getUniformLocation(g,G)}return i.locations=k,!0},Zt=(i=!1)=>!!oe&&!!M&&Jt(oe,i)&&Jt(M,i),ut=i=>{let p=n.createTexture();return n.bindTexture(n.TEXTURE_2D,p),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,i),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,i===n.LINEAR_MIPMAP_LINEAR?n.LINEAR:i),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),p},In=()=>{te&&(n.deleteTexture(te.ink),n.deleteTexture(te.under),n.deleteFramebuffer(te.buffer),te=null)},Un=()=>function(i,p,g,h,k,T,G){if(i!=="fill"||!(k>0&&T>0))return[G.width,G.height];let y=p*h,S=y*g;return[k/Math.max(1,Math.floor(k/S+1e-6)),T/Math.max(1,Math.floor(T/y+1e-6))]}(s.cellFit,s.cellSize,s.cellAspect,ie,O,Z,ge),Bn=()=>!!s.fluid&&Hn(s)==="fluid",pn=()=>{N?.release(),me=!1,Te.forEach(i=>n.deleteTexture(i)),Me.forEach(i=>n.deleteFramebuffer(i)),Te=[],Me=[]};function gn(){L&&!v&&n.deleteProgram(L.program),L=zt((i=>`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPrevious;
uniform vec2 uSize;
uniform float uAspect, uDt, uDecay, uEnergyDecay, uRadius, uSplat;
uniform vec2 uFrom, uTo, uForce;
out vec4 outColor;
${ua(i)}
float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);return length(pa-ba*h);}
void main(){
  vec2 uv=gl_FragCoord.xy/uSize;
  vec4 here=decodeFluid(texture(uPrevious,uv));
  vec4 state=decodeFluid(texture(uPrevious,uv-uDt*here.xy*vec2(1./uAspect,1.)));
  state.xy*=exp(-uDt*uDecay);
  state.z*=exp(-uDt*uEnergyDecay);
  if(uSplat>.5){
    vec2 scale=vec2(uAspect,1.);
    float d=segment(uv*scale,uFrom*scale,uTo*scale);
    float g=exp(-d*d/(uRadius*uRadius));
    state.xy+=uForce*g;
    state.z=min(1.,state.z+g*min(1.,length(uForce)*.5+.08));
  }
  float speed=length(state.xy);
  if(speed>5.)state.xy*=5./speed;
  outColor=encodeFluid(state);
}`)(b)),v?N?.release():N?.dispose(),N=b?null:function(i,p,g){let h={splat:p(ti),curl:p(ni),vorticity:p(ri),divergence:p(oi),fade:p(ai),pressure:p(ii),gradient:p(si),advect:p(li)},k=Object.values(h),T=0,G=0,y=[],S=[],_=null,Y=null,R=U=>{let fe=i.createTexture();i.bindTexture(i.TEXTURE_2D,fe),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,U),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,U),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texImage2D(i.TEXTURE_2D,0,i.RGBA16F,T,G,0,i.RGBA,i.HALF_FLOAT,null);let C=i.createFramebuffer();return i.bindFramebuffer(i.FRAMEBUFFER,C),i.framebufferTexture2D(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,fe,0),i.checkFramebufferStatus(i.FRAMEBUFFER)!==i.FRAMEBUFFER_COMPLETE?(i.deleteFramebuffer(C),i.deleteTexture(fe),null):(i.viewport(0,0,T,G),i.clearColor(0,0,0,1),i.clear(i.COLOR_BUFFER_BIT),{texture:fe,buffer:C})},V=U=>{U&&(i.deleteTexture(U.texture),i.deleteFramebuffer(U.buffer))},ae=()=>{[...y,...S,_,Y].forEach(V),y=[],S=[],_=Y=null},$=(U,fe)=>{let C=U.locations;return i.useProgram(U.program),i.bindFramebuffer(i.FRAMEBUFFER,fe.buffer),i.uniform2f(C.uTexel,1/T,1/G),C},J=(U,fe,C,Ee)=>{i.activeTexture(i.TEXTURE0+C),i.bindTexture(i.TEXTURE_2D,Ee),i.uniform1i(U[fe],C)},K=()=>i.drawArrays(i.TRIANGLES,0,3),le=U=>{let fe=U[0];U[0]=U[1],U[1]=fe};return{resize(U,fe){ae(),T=U,G=fe;let C=[R(i.LINEAR),R(i.LINEAR),R(i.NEAREST),R(i.NEAREST),R(i.NEAREST),R(i.NEAREST)];return i.bindFramebuffer(i.FRAMEBUFFER,null),C.some(Ee=>!Ee)?(C.forEach(V),!1):(y=[C[0],C[1]],S=[C[2],C[3]],_=C[4],Y=C[5],!0)},ready:()=>k.every(g),step(U,fe){if(!y.length||!_||!Y)return;let C;i.viewport(0,0,T,G),U&&(C=$(h.splat,y[1]),J(C,"uVelocity",0,y[0].texture),i.uniform2f(C.uFrom,U.from[0],U.from[1]),i.uniform2f(C.uTo,U.to[0],U.to[1]),i.uniform2f(C.uForce,U.force[0],U.force[1]),i.uniform1f(C.uAspect,fe.aspect),i.uniform1f(C.uRadius,fe.radius),K(),le(y)),fe.curl>0&&(C=$(h.curl,Y),J(C,"uVelocity",0,y[0].texture),K(),C=$(h.vorticity,y[1]),J(C,"uVelocity",0,y[0].texture),J(C,"uCurl",1,Y.texture),i.uniform1f(C.uStrength,fe.curl),i.uniform1f(C.uDt,fe.dt),K(),le(y)),C=$(h.divergence,_),J(C,"uVelocity",0,y[0].texture),K(),C=$(h.fade,S[1]),J(C,"uSource",0,S[0].texture),i.uniform1f(C.uAmount,.8),K(),le(S);for(let Ee=0;Ee<20;Ee++)C=$(h.pressure,S[1]),J(C,"uPressure",0,S[0].texture),J(C,"uDivergence",1,_.texture),K(),le(S);C=$(h.gradient,y[1]),J(C,"uPressure",0,S[0].texture),J(C,"uVelocity",1,y[0].texture),K(),le(y),C=$(h.advect,y[1]),J(C,"uVelocity",0,y[0].texture),i.uniform1f(C.uDt,fe.dt),i.uniform1f(C.uDissipation,fe.dissipation),K(),le(y),i.bindFramebuffer(i.FRAMEBUFFER,null)},get velocity(){return y[0]?.texture??null},get size(){return[T,G]},release:ae,dispose(){ae(),k.forEach(({program:U})=>i.deleteProgram(U))}}}(n,zt,i=>Jt(i))}let To=()=>{pn();let i=s.fluid;if(!(i&&Bn()&&O&&Z))return;L||gn();let p=i.resolution,g=O/Z;if(Ne=g>=1?p:Math.max(8,Math.round(p*g)),Ae=g>=1?Math.max(8,Math.round(p/g)):p,me=!!N&&N.resize(Ne,Ae),me)return void(Xe=0);let h=()=>{pn();for(let k=0;k<2;k++){let T=ut(n.LINEAR);n.texImage2D(n.TEXTURE_2D,0,b?n.RGBA8:n.RGBA16F,Ne,Ae,0,n.RGBA,b?n.UNSIGNED_BYTE:n.HALF_FLOAT,null);let G=n.createFramebuffer();n.bindFramebuffer(n.FRAMEBUFFER,G),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,T,0),Te.push(T),Me.push(G)}return n.checkFramebufferStatus(n.FRAMEBUFFER)===n.FRAMEBUFFER_COMPLETE};if(!h()){if(b)throw new Error("The glyph field could not allocate its fluid buffers.");b=!0,Ro(),gn(),h()}for(let k of Me)n.bindFramebuffer(n.FRAMEBUFFER,k),n.viewport(0,0,Ne,Ae),n.clearColor(b?.5:0,b?.5:0,0,1),n.clear(n.COLOR_BUFFER_BIT);n.bindFramebuffer(n.FRAMEBUFFER,null),Xe=0};function Ro(){oe&&!v&&n.deleteProgram(oe.program),M&&!v&&n.deleteProgram(M.program),In(),oe=zt(ha(b)),M=zt(fa),(v?d.canCompileInParallel:H)||Zt(!0)}let Ao=()=>ro(s,ge),Tr=()=>{we=!0,Se()},So=()=>Ea(s,ge),Rr=()=>{if(Ge=Dt(s.charset).length,ge=Qr(s.cellSize,s.cellAspect,ie,Ge),Be=ie,v){let g=So();if(B?.key!==g){let h=B;B=d.atlas(g,Ar,Tr),d.releaseAtlas(h,Tr),F=B.texture}return void(we=!0)}let{image:p}=Ar();n.bindTexture(n.TEXTURE_2D,F),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,n.RGBA,n.UNSIGNED_BYTE,p),p.width=p.height=1,we=!0};function Ar(){return Ta(s,ge,v)}let Fo=typeof document>"u"?void 0:document.fonts,Sr=()=>{if(!Fo?.load)return;let i=Ao();Fo.load(i,Dt(s.charset).join("")).then(()=>{if(!lt&&!mt&&Ao()===i)return v?void(B&&!B.final&&B.key===So()&&d.paintAtlas(B,Ar)):(Rr(),void Se())},()=>{})},Co=i=>i.trim().replace(/^["']|["']$/g,"").toLowerCase(),Lo=()=>{if(dt=[0,1],j&&s.levels!=="none")try{let i=document.createElement("canvas");i.width=i.height=64;let p=i.getContext("2d",{willReadFrequently:!0});j===st&&(p.imageSmoothingQuality="medium"),p.drawImage(j,0,0,64,64),dt=_i(p.getImageData(0,0,64,64).data)}catch{dt=[0,1]}},en=null,Kn=null,Qn=!1,Fr=-1/0,Jn=new Uint8Array(0),tn=null,Po=()=>{if(Qn=!1,!j||s.scope==="all")return;let i=ht||1,p=ft||1,g=Math.max(8,Math.round(i>=p?96:96*i/p)),h=Math.max(8,Math.round(p>=i?96:96*p/i));try{if(tn??(tn=document.createElement("canvas").getContext("2d",{willReadFrequently:!0})),!tn)return;let k=tn.canvas;k.width!==g||k.height!==h?(k.width=g,k.height=h):tn.clearRect(0,0,g,h),tn.drawImage(j,0,0,g,h),Kn=ba(tn.getImageData(0,0,g,h).data,g,h,null,Kn)}catch{return}if(Kn.key!=="none"){Jn.length!==g*h*4&&(Jn=new Uint8Array(g*h*4));for(let k=0;k<g*h;k++)Jn[4*k+3]=Math.round(255*Kn.subject[k]);en??(en=ut(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,en),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,g,h,0,n.RGBA,n.UNSIGNED_BYTE,Jn),Qn=!0}},Cr=()=>{if(!j)return;let i=performance.now();j instanceof HTMLVideoElement&&!(i-Ln>1500)||(Lo(),Ln=i),j instanceof HTMLVideoElement&&!(i-Fr>160)||(Po(),Fr=i),n.bindTexture(n.TEXTURE_2D,X),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1);try{n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,n.RGBA,n.UNSIGNED_BYTE,j),n.generateMipmap(n.TEXTURE_2D);let p=j;Cn=(p.videoWidth||p.naturalWidth||p.width)*(p.videoHeight||p.naturalHeight||p.height)*4*4/3}catch(p){Ft(p)}},_o=()=>{b=!n.getExtension("EXT_color_buffer_float")&&!n.getExtension("EXT_color_buffer_half_float"),Ro(),ye=v?d.vertexArray():n.createVertexArray(),v||(F=ut(n.NEAREST)),X=ut(n.LINEAR_MIPMAP_LINEAR),n.bindTexture(n.TEXTURE_2D,X),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,1,1,0,n.RGBA,n.UNSIGNED_BYTE,new Uint8Array([0,0,0,255])),n.generateMipmap(n.TEXTURE_2D),O=Z=0,Be=0,vn(),Sr(),j&&Cr()};function vn(){let i=e.clientWidth||e.clientHeight?{width:e.clientWidth,height:e.clientHeight}:e.getBoundingClientRect();Wt=!i.width||!i.height;let p=ka(s,i.width,i.height,v?d.scale:1),g=Math.max(1,Math.round(i.width*p)),h=Math.max(1,Math.round(i.height*p));if(g===O&&h===Z&&p===ie)return!1;let k=!O||Math.abs(g/h-O/Z)>.01;return ie=p,O=g,Z=h,e.width=O,e.height=Z,Be!==ie&&Rr(),(k||Bn()&&!Te.length&&!me)&&To(),we=!0,!0}let Do=null,Zn=new Float32Array(18),On=[0,0,0],Io=[1,1,1],Uo=[0,0,0,0],wt=sa(1,1,1,1,"cover"),Bo=null,Oo=0,Go=0,No=0,qo=0,zo=()=>{Do!==s&&(Do=s,On=ur(s.ink),Io=ur(s.highlight==="auto"?"#ffffff":s.highlight),Uo=s.background==="transparent"?[0,0,0,0]:[...ur(s.background),1],Zn.fill(0),s.ramp.forEach(($,J)=>Zn.set(ur($),3*J))),Bo===s&&Oo===O&&Go===Z&&No===ht&&qo===ft||(Bo=s,Oo=O,Go=Z,No=ht,qo=ft,wt=sa(O,Z,ht||1,ft||1,s.fit,s.focus)),v&&d.begin(O,Z);let i=s.fluid,p=j&&tt?ge.height/Z*tt*wt.scale[1]:1,g=(()=>{let[$,J]=Un(),K=Math.ceil(O/$-1e-4),le=Math.ceil(Z/J-1e-4);if(te&&te.columns===K&&te.rows===le)return te;In();let U=()=>{let ne=ut(n.NEAREST);return n.texStorage2D(n.TEXTURE_2D,1,b?n.RGBA8:n.RGBA16F,K,le),ne},fe=U(),C=U(),Ee=n.createFramebuffer();return n.bindFramebuffer(n.FRAMEBUFFER,Ee),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,fe,0),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT1,n.TEXTURE_2D,C,0),n.drawBuffers([n.COLOR_ATTACHMENT0,n.COLOR_ATTACHMENT1]),te={ink:fe,under:C,buffer:Ee,columns:K,rows:le}})(),h=oe.locations,k=M.locations,T=Hn(s),G=!We();n.bindFramebuffer(n.FRAMEBUFFER,g.buffer),n.viewport(0,0,g.columns,g.rows),n.useProgram(oe.program),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,X),n.uniform1i(h.uSource,0),n.activeTexture(n.TEXTURE2),n.bindTexture(n.TEXTURE_2D,(me?N?.velocity:Te[Xe])??X),n.uniform1i(h.uFluid,2),n.activeTexture(n.TEXTURE3),n.bindTexture(n.TEXTURE_2D,Le??X),n.uniform1i(h.uTrailMap,3),n.activeTexture(n.TEXTURE6),n.bindTexture(n.TEXTURE_2D,en??X),n.uniform1i(h.uScope,6),n.activeTexture(n.TEXTURE7),n.bindTexture(n.TEXTURE_2D,Ve??X),n.uniform1i(h.uTapMap,7),n.uniform1f(h.uTapOn,Mt&&j&&Ze?1:0),n.uniform1f(h.uScopeMode,Qn&&s.scope!=="all"?s.scope==="subject"?1:2:0),n.uniform1f(h.uFluidMode,me?1:0),n.uniform1i(h.uHoverMode,T==="fluid"?1:T==="lantern"?2:T==="trail"&&Ke?3:T==="loupe"?4:T==="reveal"?5:0),n.uniform1f(h.uTrailAmount,s.trail.strength),n.uniform3f(h.uLight,se.at?.[0]??-1,se.at?.[1]??-1,he(T)?se.strength:0),n.uniform3fv(h.uTrail,Ie),n.uniform1f(h.uLightRadius,s.lantern.radius),n.uniform1f(h.uLightGain,s.lantern.strength),n.uniform1f(h.uClock,performance.now()/1e3),n.uniform1f(h.uFlicker,G?1:0),n.uniform2f(h.uFluidTexel,1/Math.max(1,Ne),1/Math.max(1,Ae)),n.uniform2f(h.uResolution,O,Z);let[y,S]=Un();var _;n.uniform2f(h.uCell,y,S),n.uniform1f(h.uCount,Ge),n.uniform1f(h.uBlend,s.blend==="on"||Ge<=9&&(s.blend==="coarse"||s.blend==="auto"&&Ze)?1:0),n.uniform4f(h.uSourceMap,wt.scale[0],wt.scale[1],wt.offset[0],wt.offset[1]),n.uniform1i(h.uScene,j?0:(_=s.scene,ei[_]??3)),n.uniform1i(h.uMark,mr.indexOf(s.mark)),n.uniform1f(h.uOrder,s.glyphOrder==="text"?1:s.glyphOrder==="scatter"&&s.mark==="glyph"?2:0);let Y=s.glyphOrder==="text"&&s.textRepeat==="row"?function($){let J=Dt($),K=[];for(let le=0;le<J.length&&K.length<16;){if(!J[le].trim()){le++;continue}let U=le;for(;le<J.length&&J[le].trim();)le++;K.push(U,le-U)}return K}(s.charset):[];qe.fill(0),qe.set(Y),n.uniform2fv(h.uWords,qe),n.uniform1f(h.uWordCount,Y.length/2),n.uniform1f(h.uScale,s.scale);let R=s.clear;n.uniform4f(h.uClear,R?R.x:0,R?R.y:0,R?R.width:0,R?R.height:0),n.uniform1f(h.uClearFeather,R?R.feather:.1),n.uniform1f(h.uClearShape,R&&R.shape==="rect"?1:0),n.activeTexture(n.TEXTURE8),n.bindTexture(n.TEXTURE_2D,u??X),n.uniform1i(h.uClearMap,8);let V=ce&&!!c&&!!u;n.uniform1f(h.uClearMapOn,V?Math.min(1,Math.max(0,c.strength??.85)):0),n.uniform1f(h.uClearBend,V?.035*Math.min(1,Math.max(0,c.bend??.5)):0),n.uniform2f(h.uClearTexel,1/Math.max(1,E),1/Math.max(1,ve));let ae=performance.now();rt.fill(0);for(let $=0;$<nt.length;$++){let J=nt[$],K=4*$;rt[K]=J.x,rt[K+1]=J.y,rt[K+2]=(ae-J.born)/1e3,rt[K+3]=J.strength}n.uniform4fv(h.uPulse,rt),n.uniform3fv(h.uInk,On),n.uniform3fv(h.uRamp,Zn),n.uniform1f(h.uRampCount,s.color==="source"?0:s.ramp.length),n.uniform3fv(h.uHighlight,Io),n.uniform1f(h.uHighlightAuto,s.highlight==="auto"?1:0),n.uniform4fv(h.uBackground,Uo),n.uniform1f(h.uBrightness,s.brightness),n.uniform1f(h.uContrast,s.contrast),n.uniform1f(h.uGamma,s.gamma),n.uniform1f(h.uInvert,s.invert?1:0),n.uniform1f(h.uVignette,s.vignette),n.uniform1f(h.uSourceColor,s.color==="source"?1:0),n.uniform1f(h.uRefraction,i?i.refraction*(G?1:.25):0),n.uniform1f(h.uGlow,i?i.glow:0),n.uniform1f(h.uTime,jt),n.uniform1f(h.uDrift,G?s.drift:0),n.uniform1f(h.uFluidOn,i&&T==="fluid"&&(Te.length||me)?1:0),n.uniform1f(h.uLod,s.sample==="point"?0:Math.max(0,Math.log2(Math.max(1,p))-.5)),n.uniform1f(h.uSaturation,s.saturation),n.uniform1f(h.uShade,s.shade),n.uniform1f(h.uBackdrop,j?s.backdrop:0),n.uniform2f(h.uLevels,j&&s.levels==="auto"?dt[0]:0,j&&s.levels==="auto"?dt[1]:1),n.bindVertexArray(ye),n.drawArrays(n.TRIANGLES,0,3),n.bindFramebuffer(n.FRAMEBUFFER,null),n.viewport(0,0,O,Z),n.useProgram(M.program),n.activeTexture(n.TEXTURE1),n.bindTexture(n.TEXTURE_2D,F),n.uniform1i(k.uAtlas,1),n.activeTexture(n.TEXTURE4),n.bindTexture(n.TEXTURE_2D,g.ink),n.uniform1i(k.uCells,4),n.activeTexture(n.TEXTURE5),n.bindTexture(n.TEXTURE_2D,g.under),n.uniform1i(k.uUnder,5),n.uniform2f(k.uResolution,O,Z),n.uniform2f(k.uCell,ge.width,ge.height),n.uniform2f(k.uPitch,y,S),n.uniform1f(k.uColumns,ge.columns),n.uniform1f(k.uDotScale,s.dotScale),n.uniform2f(k.uDir,Math.cos(s.markAngle*Math.PI/180),Math.sin(s.markAngle*Math.PI/180)),n.uniform1i(k.uMark,mr.indexOf(s.mark)),n.uniform4f(k.uLine,s.linePitch,s.lineWeight,s.sparkle,0),n.uniform4f(k.uInlay,s.accents,s.shuffle,Math.floor(7*jt),Dt(s.charset).length),n.uniform1f(k.uSourceColor,s.color==="source"?1:0),n.uniform3fv(k.uRamp,Zn),n.uniform1f(k.uRampCount,s.color==="source"?0:s.ramp.length),n.uniform4f(k.uFade,On[0],On[1],On[2],s.mark==="inlay"||s.glyphOrder!=="tone"&&s.mark==="glyph"?1:0),n.drawArrays(n.TRIANGLES,0,3),v&&d.present(x,O,Z)},Ho=()=>!lt&&!mt&&!fn&&!Wt&&(Tt||Qe)&&!(typeof document<"u"&&document.hidden),er=i=>{if(Ye=!1,!Ho())return;let p=(i-Vt)/1e3,g=Math.min(1/30,Math.max(1/480,p));Vt=i,Pn=.9*Pn+.1*Math.min(p,.25),Bt=Pn>1/24?Bt+1:0;try{v&&d.overloaded&&pt<2&&Bt>10&&(pt=2),Bt>45&&pt<2&&(!v||d.atMinimum)&&(Bt=0,pt++,pt===1&&ie>1?(s={...s,maxPixelRatio:1},vn()):pt=2);let h=Zt(),k=!(Yt||pt>=2&&!(j instanceof HTMLVideoElement)||(!(j instanceof HTMLVideoElement)||j.paused||j.ended)&&(We()||!(!j&&s.scene!=="none"||s.drift>0)));k&&(jt+=g*s.speed),j instanceof HTMLVideoElement&&j.readyState>=2&&hn&&(hn=!("requestVideoFrameCallback"in j),Cr(),un++,we=!0);let T=Hn(s),G=T==="fluid"&&(yt!==null||i<St);if(G?((y,S)=>{let _=s.fluid;if(!_||!Me.length&&!me||(me?!N?.ready():!L||!Jt(L)))return;let Y=O/Z,R=yt;if(yt=null,me&&N){let J=5200*_.force*(We()?.35:1);return R&&(St=S+1e3*Math.min(9,6/Math.max(.3,_.dissipation))),void N.step(R?{from:R.from,to:R.to,force:[(R.to[0]-R.from[0])*J,(R.to[1]-R.from[1])*J]}:null,{dt:Math.min(y,1/60),radius:1.1*_.radius,curl:_.curl,dissipation:_.dissipation,aspect:Y})}let V=0,ae=0;if(R){let J=(We()?1:3)*_.force;V=(R.to[0]-R.from[0])*Y*J*4,ae=(R.to[1]-R.from[1])*J*4,St=S+7/Math.min(_.dissipation,1.1*_.dissipation)*1e3}let $=L.locations;n.bindFramebuffer(n.FRAMEBUFFER,Me[1-Xe]),n.viewport(0,0,Ne,Ae),n.useProgram(L.program),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,Te[Xe]),n.uniform1i($.uPrevious,0),n.uniform2f($.uSize,Ne,Ae),n.uniform1f($.uAspect,Y),n.uniform1f($.uDt,y),n.uniform1f($.uDecay,_.dissipation),n.uniform1f($.uEnergyDecay,1.1*_.dissipation),n.uniform1f($.uRadius,_.radius),n.uniform1f($.uSplat,R?1:0),n.uniform2f($.uFrom,R?.from[0]??0,R?.from[1]??0),n.uniform2f($.uTo,R?.to[0]??0,R?.to[1]??0),n.uniform2f($.uForce,V,ae),n.drawArrays(n.TRIANGLES,0,3),Xe=1-Xe})(g,i):yt=null,he(T)&&(G=((y,S)=>{let _=s.lantern,Y=se.target;if(Y){let V=se.at;if(V)if(We())V[0]=Y[0],V[1]=Y[1];else{let J=1-Math.exp(-_.follow*y);V[0]+=(Y[0]-V[0])*J,V[1]+=(Y[1]-V[1])*J}else se.at=[Y[0],Y[1]];let ae=se.at,$=se.trail[se.trail.length-1];_.trail>0&&(!$||S-$.born>28&&Math.hypot(ae[0]-$.x,ae[1]-$.y)>.004)&&(se.trail.push({x:ae[0],y:ae[1],born:S}),se.trail.length>12&&se.trail.shift())}se.strength+=((Y?1:0)-se.strength)*(1-Math.exp(-y*(Y?9:5)));let R=se.trail;for(let V=R.length-1;V>=0;V--)_.trail>0&&S-R[V].born<4e3*_.trail||R.splice(V,1);Ie.fill(0);for(let V=0;V<R.length;V++){let ae=R[V];Ie[3*V]=ae.x,Ie[3*V+1]=ae.y,Ie[3*V+2]=.55*Math.exp(-(S-ae.born)/1e3/Math.max(.01,_.trail))}return se.strength>.003||R.length>0})(g,i)||G),T==="trail"){let y=!!be?.active;G=(S=>{let _=ct();return!(!_||!_.active||(_.step(S),n.bindTexture(n.TEXTURE_2D,Le),n.texSubImage2D(n.TEXTURE_2D,0,0,0,_.width,_.height,n.RGBA,n.UNSIGNED_BYTE,_.pixels),Ke=!0,0))})(g)||G,y&&!be?.active&&(we=!0)}if((de?.live||Mt)&&(G=z(g)||G,Mt||(we=!0)),nt.length){for(let y=nt.length-1;y>=0;y--)i-nt[y].born>=2400&&nt.splice(y,1);G=!0,nt.length||(we=!0)}c&&I(),h&&(G||we||k&&i-De>=kt*ui())&&(zo(),De=i,we=!1,!Qe||et&&!j||(Qe=!1,Gt())),(k||G||yt||!h)&&(Ye=!0,fr(er))}catch(h){fn=!0,Ft(h)}};function Se(){!Ye&&Ho()&&(Vt=performance.now(),Ye=!0,fr(er))}let Lr=(i,p)=>{let g=e.getBoundingClientRect();if(!g.width||!g.height)return null;let h=(i-g.left)/g.width,k=(p-g.top)/g.height;return h<-.05||h>1.05||k<-.05||k>1.05?null:[h,1-k]},Pr=i=>{let p=Hn(s);if(p==="none"||Yt)return $e=null,void(se.target=null);if(he(p))return se.target=i?[i[0],1-i[1]]:null,$e=null,void Se();if(p==="trail"){let g=ct();return g?(i?g.move(i[0],1-i[1],s.trail.radius,performance.now()):g.leave(),$e=null,void Se()):void 0}i?($e&&(yt=yt?{from:yt.from,to:i}:{from:$e,to:i}),$e=i,Se()):$e=null},Xo=r.interactionTarget??window,Wo={target:Xo,move:i=>{i.type==="pointerdown"&&function(g){if(s.tap==="none"||!j||!Ze||Yt||lt||We()||g.button!==0||typeof Element<"u"&&g.target instanceof Element&&g.target.closest("button, a, input, select, summary, textarea, label"))return;let h=Lr(g.clientX,g.clientY);!h||h[0]<0||h[0]>1||h[1]<0||h[1]>1||(s.tap==="surface"?mn(h[0],1-h[1],1):(nt=[...nt,{x:h[0],y:1-h[1],born:performance.now(),strength:1}].slice(-4),Se()))}(i);let p=Lr(i.clientX,i.clientY);Xo===window&&(Wo.inside=!!p),Pr(p)},leave:()=>{$e=null,be?.leave(),se.target&&(se.target=null,Se())},near:()=>Tt},nn=[pi(Wo)],_r=()=>{let i=vn();dn(),c&&(Re=!0,we=!0),(i||we)&&Se()},Dr=l?Wr(l.element,_r):()=>{};nn.push(Wr(e,_r),()=>Dr()),nn.push(function(i,p,g){if(typeof IntersectionObserver!="function")return()=>{};let h=Xr.get(p);if(!h){let G=new Map;h={observer:new IntersectionObserver(pa(G),{rootMargin:p}),watch:G},Xr.set(p,h)}let{observer:k,watch:T}=h;return ga(T,i,g)||k.unobserve(i),k.observe(i),()=>{va(T,i,g)&&k.unobserve(i),T.size||(k.disconnect(),Xr.delete(p))}}(e,"25% 0px",i=>{Tt=i.isIntersecting,Tt&&(we=!0,Se())})),nn.push(gi(()=>{document.hidden||(we=!0,Se())})),nn.push(vi(()=>{we=!0,Se()})),nn.push(Rn(to,i=>{let p=i.fontfaces??[],g=s.font.split(",").map(Co);p.some(h=>g.includes(Co(h.family)))&&Sr()})),ue(),nn.push(()=>{c=null,ue()});let Ir=i=>{i?.preventDefault(),mt=!0,Ye&&dr(er),Ye=!1},Ur=()=>{mt=!1,v&&(n=d.gl),D.length=0,A=null,B=null,oe=M=L=null,te=null,Te=[],Me=[],N=null,me=!1,Le=null,be=null,Ke=!1,en=null,Qn=!1,Ve=null,de=null,Mt=!1,u=null,ce=!1,E=ve=0,Re=!0;try{_o(),we=!0,Se()}catch(i){Ft(i)}},Vo={lost:()=>Ir(),restored:Ur,rescale:()=>{vn()&&Se()},size:()=>[O,Z],bytes:()=>{let i=b?4:8;return O*Z*4+Cn+(te?te.columns*te.rows*i*2:0)+Ne*Ae*i*(me?6:Te.length)+(be?be.width*be.height*4:0)}};v?d.join(Vo):(e.addEventListener("webglcontextlost",Ir),e.addEventListener("webglcontextrestored",Ur));let Br=()=>{it&&(it.pause(),it.removeAttribute("src"),it.load(),it=null),_e&&j instanceof HTMLVideoElement&&"cancelVideoFrameCallback"in j&&j.cancelVideoFrameCallback(_e),_e=0},Or=()=>{st?.close(),st=null},Za=async i=>{let p=await createImageBitmap(i,{premultiplyAlpha:"none"}),g=[p.width,p.height],h=function(k,T,G,y,S,_,Y=8){if(!(G>=16&&y>=16&&k>0&&T>0&&S>0))return 1;let R=Y/S/(_==="cover"?Math.min(k/G,T/y):Math.max(k/G,T/y));return R>.5?1:2**-Math.floor(Math.log2(1/R))}(p.width,p.height,O,Z,ge.height,s.fit);if(h===1)return{element:p,owned:!0,natural:g};try{return{element:await createImageBitmap(p,{resizeWidth:Math.max(1,Math.round(p.width*h)),resizeHeight:Math.max(1,Math.round(p.height*h)),resizeQuality:"medium",premultiplyAlpha:"none"}),owned:!0,natural:g}}finally{p.close()}},Gr=i=>new Promise((p,g)=>{let h=new Image;h.crossOrigin="anonymous",h.decoding="async",h.onload=()=>p({element:h,owned:!1}),h.onerror=()=>g(new Error("The glyph field could not load this image.")),h.src=i}),jo=(i,p,g)=>{let{element:h,owned:k}=i;if(lt||g!==et)return void(k&&h instanceof HTMLVideoElement?(h.pause(),h.removeAttribute("src"),h.load()):k&&h.close());h!==j&&(Br(),Or()),it=k&&h instanceof HTMLVideoElement?h:null,!k||h instanceof HTMLVideoElement||(st=h);let T=h!==j;j=h,Ze=typeof p=="string"||p instanceof HTMLImageElement||p instanceof HTMLVideoElement,tt=h instanceof HTMLVideoElement?h.videoHeight:h instanceof HTMLImageElement?h.naturalHeight:h.height,ht=i.natural?.[0]??(h instanceof HTMLVideoElement?h.videoWidth:h instanceof HTMLImageElement?h.naturalWidth:h.width),ft=i.natural?.[1]??tt,hn=!0,h instanceof HTMLVideoElement&&T&&(G=>{let y=G;if(!y.requestVideoFrameCallback)return;let S=()=>{lt||j!==G||(hn=!0,Se(),_e=y.requestVideoFrameCallback(S))};_e=y.requestVideoFrameCallback(S)})(h),mt||Cr(),we=!0,Se()},Yo=(i,p)=>{Qe&&i===et&&(Qe=!1,Gt()),Ft(p)},Nr=i=>{let p=++et;if(!i)return Br(),Or(),j=null,ht=ft=tt=Cn=0,Ze=!1,we=!0,Se(),Promise.resolve();if((g=>!(typeof g=="string"||g instanceof HTMLImageElement&&!g.complete||g instanceof HTMLVideoElement&&g.readyState<2))(i)){try{jo({element:i,owned:!1},i,p)}catch(g){Yo(p,g)}return Promise.resolve()}return(async g=>{if(typeof g!="string")return g instanceof HTMLImageElement&&!g.complete?g.decode().then(()=>({element:g,owned:!1})):g instanceof HTMLVideoElement&&g.readyState<2?new Promise((T,G)=>{g.addEventListener("loadeddata",()=>T({element:g,owned:!1}),{once:!0}),g.addEventListener("error",()=>G(new Error("The glyph field could not load this video.")),{once:!0})}):{element:g,owned:!1};if(Ii.test(g))return new Promise((T,G)=>{let y=document.createElement("video");y.crossOrigin="anonymous",y.muted=!0,y.loop=!0,y.playsInline=!0,y.preload="auto",y.addEventListener("loadeddata",()=>{y.play().catch(()=>{}),T({element:y,owned:!0})},{once:!0}),y.addEventListener("error",()=>G(new Error("The glyph field could not load this video.")),{once:!0}),y.src=g});if(typeof createImageBitmap!="function"||typeof fetch!="function")return Gr(g);let h;try{h=await(await fetch(g).then(T=>{if(!T.ok)throw new Error("The glyph field could not load this image.");return T})).blob()}catch(T){if(T instanceof Error&&T.message.startsWith("The glyph field"))throw T;return Gr(g)}if(!/svg/i.test(h.type))try{return await Za(h)}catch{}let k=URL.createObjectURL(h);try{return await Gr(k)}finally{URL.revokeObjectURL(k)}})(i).then(g=>jo(g,i,p),g=>Yo(p,g))};_o(),dn();let $o=r.source??null;return $o?(et=1,Nr($o)):Se(),{canvas:e,ready:Nt,get settings(){return s},update(i){let p=s,{element:g,rest:h}=o(i);if("clear"in i&&l?.element!==g?.element?(Dr(),l=g,Dr=g?Wr(g.element,_r):()=>{}):"clear"in i&&(l=g),"clear"in i){let k=a(i.clear)?i.clear:null;k!==c&&(c=k,Re=!0,we=!0,ue(),Se())}s=Kr(g?{...h,clear:s.clear}:h,s),dn(),i.label&&e.setAttribute("aria-label",i.label),s.maxPixelRatio!==p.maxPixelRatio&&vn(),s.charset===p.charset&&s.cellSize===p.cellSize&&s.cellAspect===p.cellAspect&&s.font===p.font&&s.fontWeight===p.fontWeight&&s.glyphScale===p.glyphScale||(Rr(),Sr()),s.levels!==p.levels&&Lo(),s.scope===p.scope||mt||(Po(),Fr=performance.now()),((!!p.fluid&&Hn(p)==="fluid")!==Bn()||s.fluid&&p.fluid&&s.fluid.resolution!==p.fluid.resolution)&&To(),"source"in i&&Nr(i.source??null),we=!0,Se()},setSource:Nr,pointer(i,p=0){if(i===null)return void Pr(null);let g=e.getBoundingClientRect();Pr(Lr(g.left+i,g.top+p))},redraw(){if(!(lt||mt||fn)&&O)try{Zt(!(Qe&&(v?d.canCompileInParallel:H)))&&(zo(),Qe||(we=!1))}catch(i){fn=!0,Ft(i)}},pulse(i={}){if(lt||We())return;let p=e.getBoundingClientRect();if(!p.width||!p.height)return;let g=i.x??p.width/2,h=i.y??p.height/2;if(i.element){let T=i.element.getBoundingClientRect();g=T.left+T.width/2-p.left,h=T.top+T.height/2-p.top}let k=Math.max(0,Math.min(2,i.strength??1));s.tap==="surface"&&j&&Ze?mn(g/p.width,h/p.height,k):(nt=[...nt,{x:g/p.width,y:h/p.height,born:performance.now(),strength:k}].slice(-4),Se())},play(){Yt=!1,j instanceof HTMLVideoElement&&j.play().catch(()=>{}),we=!0,Se()},pause(){Yt=!0,j instanceof HTMLVideoElement&&j.pause()},resize(){vn()&&Se()},destroy(){if(!lt){if(lt=!0,Ye&&dr(er),Ye=!1,nn.forEach(i=>i()),v?d.leave(Vo):(e.removeEventListener("webglcontextlost",Ir),e.removeEventListener("webglcontextrestored",Ur)),Br(),Or(),j=null,!mt)if(pn(),In(),n.deleteTexture(X),Le&&n.deleteTexture(Le),en&&n.deleteTexture(en),u&&n.deleteTexture(u),v)d.releaseAtlas(B,Tr),N?.release();else{n.deleteTexture(F);for(let i of[oe,M,L])i&&n.deleteProgram(i.program);N?.dispose(),D.forEach(i=>n.deleteShader(i)),ye&&n.deleteVertexArray(ye)}B=null}}}}var so={standard:{label:"Classic ASCII",chars:" .:-=+*#%@"},asciify:{label:"Asciify",chars:" .:-=+YCIFSA#@"},minimal:{label:"Minimal",chars:" .:+"},detailed:{label:"Detailed",chars:" .,:;-~=+*xX#%@"},letters:{label:"Letters",chars:" .liLTYCFSAWM"},technical:{label:"Technical",chars:" ._:;+/>=][{}*$#@"},blocks:{label:"Tonal blocks",chars:" \u2591\u2592\u2593\u2588"},braille:{label:"Braille",chars:" \u2801\u2803\u2807\u2847\u28C7\u28E7\u28F7\u28FF"},fish:{label:"Fish",chars:" .'-,:;txoSX%#8@"},kanji:{label:"Kanji (Japanese)",chars:" \u4E00\u4E8C\u4EBA\u5C0F\u5927\u4E2D\u65E5\u672C\u76EE\u7530\u9577\u9593\u8A9E\u66F8\u66DC\u9A5A\u9727"}};function uo(e){if(e)return Object.prototype.hasOwnProperty.call(so,e)?so[e].chars:e.startsWith(" ")?e:" "+e}var Bi={ascii:{mark:"glyph",charset:" .:-=+*#%@"},blocks:{mark:"glyph",charset:" \u2591\u2592\u2593\u2588"},braille:{mark:"glyph",charset:" \u2801\u2803\u2807\u2847\u28C7\u28E7\u28F7\u28FF"},dots:{mark:"dot"},lines:{mark:"glyph",charset:" -\u2550\u256A\u256C"},cross:{mark:"glyph",charset:" \xB7+xX#"},diagonal:{mark:"glyph",charset:" /\u2571\u2573"},diamond:{mark:"glyph",charset:" \xB7\u25C7\u25C8\u25C6"},mixed:{mark:"glyph",charset:" .:+/\u25C7#@"},pixel:{mark:"pixel"},mosaic:{mark:"mosaic"},lego:{mark:"lego"},voxel:{mark:"voxel"},disco:{mark:"disco"},dither:{mark:"dither"},hex:{mark:"hex"},led:{mark:"led"},cmyk:{mark:"cmyk"},stipple:{mark:"stipple"},engraving:{mark:"engraving"},crosshatch:{mark:"crosshatch"},woodblock:{mark:"woodblock"},risograph:{mark:"risograph"},pointillism:{mark:"pointillism"}};var Oi=/\p{L}/u,Gi=new Set(Object.values(so).map(e=>e.chars));var Ni=new Set(["glyph","inlay"]),Vn=e=>Ni.has(e??"glyph"),qi=e=>({cellSize:Math.max(7,e.cellSize??8),cellAspect:.62,glyphScale:.9}),Ia=new WeakSet,Ua=e=>{Ia.add(e)},ho=e=>e&&!Ia.has(e)?e.current.charset:void 0;function fo(e,r){let t=uo(r);if(!t)return e;if(Vn(e.mark))return{...e,charset:t,...co(t,e)};let o={...e,...qi(e)};return{...o,mark:"glyph",charset:t,...co(t,o)}}var pr=null;var Fa=new Set;var Ca=12,je=new Set,It=null,Yn=null,vr=0,jn=-1e9,xr=0,yr=0,oo=!1,ao=!1,zi=()=>{let e=Yn?.timeline?.currentTime;return typeof e=="number"?e:null};var io=()=>typeof performance<"u"?performance.now():Date.now(),mo=()=>typeof innerHeight=="number"?innerHeight:0;function wr(e,r=e.getBoundingClientRect()){if(e.isConnected===!1||typeof e.getClientRects=="function"&&e.getClientRects().length===0)return 1/0;let t=r.bottom<0?-r.bottom:r.top-mo();return t>0?t:0}function Hi(){try{let e=Yn?.querySelectorAll?.("dialog:modal");return e?.length?e[e.length-1]:null}catch{return null}}var Xi=1e8;function Ba(e,r){if(e.eager)return void(e.wanted=!0);let t=mo(),o=wr(e.host,r);!t||o<=2*t?e.wanted=!0:o>3*t&&(e.wanted=!1)}function Wi(e){let r=!1;for(let t of e)if(t?.target)for(let o of je)o.host===t.target&&(Ba(o,t.boundingClientRect??void 0),r=!0);r&&Fn()}var La=()=>Fn(),br=0,Mr=0,Pa=()=>{let e=typeof scrollY=="number"?scrollY:0;e!==Mr&&(br=e>Mr?1:-1),Mr=e};function Vi(e,r){return!r||!br||e.getBoundingClientRect().top>0==br>0?r:2*r}var gr=null,Oa=e=>{gr!==e&&(gr?.removeEventListener?.("close",La,!0),gr?.removeEventListener?.("scroll",Pa,!0),e?.addEventListener?.("close",La,!0),e?.addEventListener?.("scroll",Pa,{capture:!0,passive:!0}),gr=e)},lo=new WeakSet,An=0;function po(){An||typeof requestIdleCallback!="function"||(An=requestIdleCallback(ji,{timeout:2e3}))}function ji(e){An=0;let r=[...je].filter(t=>!t.live&&t.prewarm&&!lo.has(t)).sort((t,o)=>wr(t.host)-wr(o.host));for(let t of r){if(e.timeRemaining()<2&&!e.didTimeout)return void po();lo.add(t);try{t.prewarm()}catch{}}}function Yi(e){Yn!==e.doc&&(Yn=e.doc,je.clear(),vr=xr=yr=br=0,jn=-1e9,Mr=typeof scrollY=="number"?scrollY:0),Oa(Yn),je.add(e);let r=function(){let t=typeof IntersectionObserver=="function"?IntersectionObserver:null;if(!t)return null;if(It?.ctor!==t){It?.list.forEach(o=>o.disconnect()),It={ctor:t,list:["200% 0px","300% 0px","0px"].map(o=>new t(Wi,{rootMargin:o}))};for(let o of je)It.list.forEach(a=>a.observe(o.host))}return It.list}();r?.forEach(t=>t.observe(e.host)),r?Ba(e):e.wanted=!0,Fn(),e.live||po()}function Fn(e=!1){if(oo)ao=!0;else{oo=!0;try{do{ao=!1;let r=io(),t=zi();(e||(t===null?r-jn>16||r<jn:t!==jn))&&(jn=t??r,xr=yr=0);for(let n of je)n.host.isConnected===!1&&(n.wanted=!1);for(let n of je)n.live&&!n.wanted&&n.release();let o=[...je].filter(n=>n.live&&!n.shared),a=Hi(),l=n=>!!a&&!a.contains(n.host),c=n=>wr(n.host)+(l(n)?Xi:0),s=n=>n.eager&&!l(n),f=()=>o.filter(n=>n.live&&!n.shared).map(n=>[n,c(n)+(s(n)?0:1e9)]).sort((n,b)=>b[1]-n[1]);for(let n=o.length-Ca,b=n>0?f():[];n>0;n--)b.shift()?.[0].release();let m=xa(),d=1*mo(),x=()=>[...je].filter(n=>n.live&&n.shared&&c(n)>d).sort((n,b)=>c(b)-c(n));if(m?.overBudget)for(let n of x()){if(!m.overBudget)break;n.release()}let v=[...je].filter(n=>n.wanted&&!n.live).map(n=>[n,n.eager?-1:c(n)]).map(([n,b])=>[n,b,b>0?Vi(n.host,b):b]).sort((n,b)=>n[2]-b[2]),w=0;for(let[n,b]of v){if(!je.has(n)||n.live)continue;if(m&&!m.roomy){let F=x()[0];if(!F||c(F)<=c(n)||(F.release(),!m.roomy))break}if(!n.eager&&(xr>=4||yr>=2)&&(!e||w)){vr||(vr=requestAnimationFrame(()=>{vr=0,Fn(!0)}));break}if(o.filter(F=>F.live&&!F.shared).length>=Ca){let F=f()[0]?.[0];if(!F||(s(F)?!n.eager||c(F)<=c(n):!n.eager&&c(F)<=b))break;F.release()}let H=io();n.mount(),xr+=io()-H,w++,n.eager||yr++,n.live&&!n.shared&&o.push(n)}}while(ao)}finally{oo=!1}}}var Ga='ui-monospace, "SF Mono", Menlo, Consolas, monospace',_a=new Map,$i=".:-=+*#%@";function Ki(e,r=Ga){let t=`${r}\0${e}`,o=_a.get(t);if(o)return o;let a={max:1,mean:1};try{let l=typeof document>"u"?null:Object.assign(document.createElement("canvas"),{width:48,height:48}).getContext("2d",{willReadFrequently:!0});if(l&&typeof l.getImageData=="function"){l.font=`500 36px ${r}`,l.textAlign="center",l.textBaseline="middle";let c=v=>{l.clearRect(0,0,48,48),l.fillStyle="#000",l.fillText(v,24,25);let w=l.getImageData(0,0,48,48).data,n=0;for(let b=3;b<w.length;b+=4)n+=w[b];return n/255},s=v=>[...v].filter(w=>w.trim()).map(c),f=v=>v.reduce((w,n)=>w+n,0)/Math.max(1,v.length),m=s(e),d=s($i),x=c("@");m.length&&x>0&&f(d)>0&&(a={max:Math.max(...m)/x,mean:f(m)/f(d)})}}catch{}return _a.set(t,a),a}function co(e,r){let{max:t,mean:o}=Ki(e,r.font??Ga),a=r.glyphScale??.8,l=r.gamma??1,c=r.fontWeight??500;return t>1.15?{glyphScale:Math.max(.3,a*Math.max(.62,t**-.36)),gamma:l,fontWeight:c}:o>1.5?{glyphScale:Math.max(.3,a*o**-.25),gamma:l,fontWeight:c}:t<.85?{glyphScale:Math.min(1.6,a*Math.min(1.3,t**-.3)),gamma:l,fontWeight:t<.6?Math.max(c,700):c}:{glyphScale:a,gamma:l,fontWeight:c}}var Sn=new WeakMap;function go(e,r){for(let t of Sn.get(e)?.keys()??[])t.getAttribute("src")!==r&&(t.src=r)}function vo(e){let r=Sn.get(e);Sn.delete(e),r?.forEach(t=>t())}function xo(e,r,t,o,a){let l=document.createElement("img");l.alt="",l.decoding="async",l.setAttribute("aria-hidden","true"),l.setAttribute("style",`${t};object-fit:cover`),l.style.opacity="1",l.dataset.asciiPoster="",l.src=r;let c=e.style.getPropertyValue("position"),s=typeof getComputedStyle=="function"&&getComputedStyle(e).position==="static";s&&e.style.setProperty("position","relative");let f=e.style.getPropertyValue("isolation"),m=/z-index:\s*-1/.test(t)&&typeof getComputedStyle=="function"&&getComputedStyle(e).isolation==="auto";m&&e.style.setProperty("isolation","isolate"),a?.parentElement===e?e.insertBefore(l,a):e.appendChild(l);let d=!1,x=()=>{d||(d=!0,l.remove(),Sn.get(o)?.delete(l),s&&(c?e.style.setProperty("position",c):e.style.removeProperty("position")),m&&(f?e.style.setProperty("isolation",f):e.style.removeProperty("isolation")))},v=Sn.get(o)??new Map;return v.set(l,x),Sn.set(o,v),{show(w){l.style.opacity=w?"1":"0"},remove:x}}function Da(e){let r=document.createElement("canvas");for(let t of e.getAttributeNames?.()??[])t!=="width"&&t!=="height"&&r.setAttribute(t,e.getAttribute(t));return r.style.cssText=e.style.cssText,Object.assign(r.dataset,e.dataset),e.replaceWith?e.replaceWith(r):e.parentElement&&(e.parentElement.insertBefore(r,e),e.remove()),r}function Na(e){let{host:r,kit:t}=e,o,a=e.canvas,l=null,c=!1,s=!1,f=!1,m=!1,d={},x={},v=e.source,w=!1,n={},b=null,H=null,F=!1,X=null,oe=()=>{},M=!e.ownPoster&&t?.current.poster?xo(r,t.current.poster,e.place,t,a):null,L=()=>{if(!pr||t?.current.globalLook===!1||t?.current.charset||!Vn(x.mark)&&!e.glyphs||x.glyphOrder!=="scatter"&&!Gi.has(x.charset??"")&&Oi.test(x.charset??""))return;let A=pr.style?Bi[pr.style]:void 0,D=A?.mark??(Vn(x.mark)?x.mark??"glyph":"glyph"),O=Vn(D)?pr.charset||(A&&"charset"in A?A.charset:void 0):void 0;return A||O?{mark:D,charset:O}:void 0},B=()=>({...e.glyphs?Object.fromEntries(Object.keys(e.glyphs()).map(A=>[A,x[A]]).filter(([,A])=>A!==void 0)):{},mark:x.mark??"glyph",charset:x.charset??" .,:-=+*#%@",glyphScale:x.glyphScale??.8,gamma:x.gamma??1,fontWeight:x.fontWeight??500}),te=A=>{if(!A.charset)return{...B(),mark:A.mark};let D=e.glyphs&&!Vn(x.mark)?e.glyphs():{};return{...D,mark:A.mark,charset:A.charset,...co(A.charset,{...x,...D})}},Te=()=>{let A=L(),D=A&&`${A.mark}\0${A.charset??""}`;return D===o?null:(o=D,A?te(A):B())},Me={host:r,doc:document,eager:t?.current.lazy===!1,wanted:!1,live:!1,poster:!!M||!!e.ownPoster,mount(){if(s||l)return;c&&(a=e.canvas=Da(a)),c=!0,x={...e.options(),...d},o=void 0;let A=Te(),D;try{D=Sa(a,{...x,...A,...v===void 0?{}:{source:v},onError:()=>{l===D&&N()}})}catch{return void N()}l=D,Me.live=!0,Me.shared=Ma(a);let O=a;if(Me.shared)oe=()=>{};else{let Z=0,ie=()=>{l===D&&(M?.show(!0),clearTimeout(Z),Z=setTimeout(()=>{l===D&&a===O&&(Me.release(),Fn())},1e3))},Be=()=>{clearTimeout(Z),requestAnimationFrame(()=>requestAnimationFrame(()=>{l===D&&M?.show(!1)}))};O.addEventListener?.("webglcontextlost",ie),O.addEventListener?.("webglcontextrestored",Be),oe=()=>{clearTimeout(Z),O.removeEventListener?.("webglcontextlost",ie),O.removeEventListener?.("webglcontextrestored",Be)}}w&&D.pause(),D.ready.then(()=>{l===D&&(F=!0,M?.show(!1),b?.(),b=H=null)},()=>{}),e.onMount?.(D,a)},release(){if(!l)return;let A=l;l=null,Me.live=!1,F=!1,oe(),X?.clear(),X=null,n=A.settings,A.destroy(),Me.shared?s||(a.width=a.width,c=!1):((D=>{try{let O=D.getContext("webgl2");O&&!O.isContextLost?.()&&O.getExtension("WEBGL_lose_context")?.loseContext()}catch{}})(a),s||(a=e.canvas=Da(a),c=!1)),M?.show(!0),e.onRelease?.()},prewarm(){if(s||l)return;x={...e.options(),...d};let A=L();Ra(a,{...x,...A?te(A):{}})}};function N(){f||(f=!0,me(),m||e.onFail())}function me(){s||(s=!0,Me.release(),function(A){je.delete(A)&&([...je].some(D=>D.host===A.host)||It?.list.forEach(D=>D.unobserve(A.host)),!je.size&&It&&(It.list.forEach(D=>D.disconnect()),It=null),je.size||(Oa(null),An&&typeof cancelIdleCallback=="function"&&cancelIdleCallback(An),An=0),Fn())}(Me),Fa.delete(ye),a.remove(),f?M?.show(!0):M?.remove())}let ye={relook(){l||(ie=>{lo.delete(ie),je.has(ie)&&po()})(Me);let A=Te();if(!A||!l)return;let D=l,O=F&&!(t?.current.reducedMotion??(typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches));X?.clear(),X=null,O&&(D.redraw(),X=function(ie,Be){if(!ie.width||!ie.height||typeof document>"u")return null;let ge=document.createElement("canvas");ge.width=ie.width,ge.height=ie.height;let Ge=ge.getContext("2d");if(!Ge||typeof ge.animate!="function")return null;try{Ge.drawImage(ie,0,0)}catch{return null}ge.setAttribute("aria-hidden","true"),ge.dataset.asciiSweep="",ge.setAttribute("style",Be);let Ne=document.createElement("span"),Ae,Xe;Ne.setAttribute("aria-hidden","true"),Ne.dataset.asciiSweep="",Ne.setAttribute("style",`${Be};right:auto;width:2px;margin-left:-1px;opacity:0;background:var(--ascii-sweep, #f3ba32);box-shadow:0 0 10px 1px color-mix(in srgb, var(--ascii-sweep, #f3ba32) 40%, transparent)`),ie.after(ge,Ne);let j=()=>{Ae?.cancel(),Xe?.cancel(),ge.remove(),Ne.remove()};return{clear:j,reveal(){if(!ge.isConnected)return;let Ze={duration:200,delay:40,easing:"cubic-bezier(.23,1,.32,1)",fill:"both"};Ae=ge.animate([{clipPath:"inset(0% 0% 0% 0%)"},{clipPath:"inset(0% 0% 0% 100%)"}],Ze);let it=ie.clientWidth||ie.getBoundingClientRect().width;Xe=Ne.animate([{transform:"translateX(0px)",opacity:.35},{opacity:.35,offset:.7},{transform:`translateX(${it}px)`,opacity:0}],Ze),Ae.onfinish=j}}}(a,e.place)),D.update(A);let Z=X;Z&&requestAnimationFrame(()=>requestAnimationFrame(()=>{X===Z&&l===D?Z.reveal():Z.clear()}))}};return{field:{get canvas(){return a},get ready(){return l?l.ready:H??(H=new Promise(A=>{b=A}))},get settings(){return l?.settings??n},update(A){if(d={...d,...A},x={...x,...A},!l)return;let D=Te(),O=L();l.update(O?{...A,...te(O)}:D?{...A,...D}:A)},setSource:A=>(v=A,l?l.setSource(A):Promise.resolve()),pointer(A,D){l?.pointer(A,D)},redraw(){l?.redraw()},pulse(A){l?.pulse(A)},play(){w=!1,l?.play()},pause(){w=!0,l?.pause()},resize(){l?.resize()},destroy(){me()}},get canvas(){return a},get live(){return!!l},get failed(){return f},start(){Fa.add(ye),m=!0;try{Yi(Me)}finally{m=!1}},destroy:me}}var Qi=(e,r=0,t=1)=>Math.min(t,Math.max(r,e));var Ut,Er=()=>typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;var yo={scene:"none",background:"transparent",color:"ink",levels:"none",fit:"cover",focus:{x:.5,y:.5},vignette:0,drift:0,hover:"none",shade:0,contrast:1,brightness:0,gamma:1,maxPixelRatio:2,clear:!1};function $n(e,r,t){let o=(e??"").trim(),a=/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(o);if(a?o=qa(r,a[1])||(a[2]??"").trim():o.startsWith("--")&&(o=qa(r,o)),!o)return t?$n(t,r):null;if(/^#[\da-f]{6}$/i.test(o))return o.toLowerCase();if(/^#[\da-f]{3}$/i.test(o))return`#${[...o.slice(1)].map(m=>m+m).join("")}`.toLowerCase();let l=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(o);if(l)return za([+l[1],+l[2],+l[3]]);if(Ut===void 0)try{Ut=typeof document>"u"?null:Object.assign(document.createElement("canvas"),{width:1,height:1}).getContext("2d",{willReadFrequently:!0})}catch{Ut=null}if(!Ut)return t?$n(t,r):null;Ut.clearRect(0,0,1,1),Ut.fillStyle="#000",Ut.fillStyle=o,Ut.fillRect(0,0,1,1);let[c,s,f]=Ut.getImageData(0,0,1,1).data;return za([c,s,f])}var qa=(e,r)=>typeof getComputedStyle=="function"?getComputedStyle(e).getPropertyValue(r).trim():"",za=e=>`#${e.map(r=>Math.round(Qi(r,0,255)).toString(16).padStart(2,"0")).join("")}`,Ji=e=>{let r=parseInt(e.slice(1,7),16);return[r>>16&255,r>>8&255,255&r]};function Mo(e){let r=typeof getComputedStyle=="function"?getComputedStyle(e):null,t=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?/i.exec(r?.backgroundColor??"");if(t&&(t[4]===void 0?1:t[4].endsWith("%")?parseFloat(t[4])/100:parseFloat(t[4]))>=.5)return .2126*+t[1]+.7152*+t[2]+.0722*+t[3]<128;let o=$n(r?.color??"",e);if(!o)return typeof matchMedia=="function"&&matchMedia("(prefers-color-scheme: dark)").matches;let[a,l,c]=Ji(o);return .2126*a+.7152*l+.0722*c>140}function Ha(){let e=[];return{set(r,t,o){e.some(([a,l])=>a===r&&l===t)||e.push([r,t,r.style.getPropertyValue(t)]),r.style.setProperty(t,o)},restore(){for(let[r,t,o]of e.reverse())o?r.style.setProperty(t,o):r.style.removeProperty(t);e.length=0}}}function wo(e,r){let t={...e,...r},o=e.look,a=r.look;return a&&(t.look=Object.fromEntries(Object.entries({...o,...a}).filter(([,l])=>l!==void 0))),t}var cn=(e,r,t,o)=>typeof e=="number"&&Number.isFinite(e)?Math.min(o,Math.max(t,e)):r;function Xa(e){return e==="dots"?" \xB7\u2219\u2022\u25CF":uo(e)}function bo(e,r){if(!r||!r.preset||typeof r.preset.mount!="function")throw new TypeError("background() needs a preset, such as `aurora` imported from asciify-engine/kit.");let t=r.preset,o=r.poster,a=M=>({...M,poster:M.preset===t?o:void 0}),l={current:a({...r})};Ua(l);let c=null,s=!1,f=!1,m=new Set,d=()=>{let M=l.current,L=M.preset;return{speed:cn(M.speed,L.speed,0,5),cellSize:cn(M.cellSize,L.cellSize,3,96),charset:Xa(M.charset),cursor:M.look?.hover!=="none"&&(M.cursor??L.cursor),tap:M.tap==="ring"||M.tap==="surface"?M.tap:void 0,mark:M.mark==="glyph"||M.mark==="dot"?M.mark:void 0,clear:M.clear??!1,clearMap:{padding:cn(M.clearPadding,8,0,400),softness:cn(M.clearSoftness,28,0,600),strength:cn(M.clearStrength,.85,0,1)},dither:cn(M.dither,0,0,1),accent:M.accent,text:M.text?.trim()||"ASCIIFY",look:M.look}},x=M=>{let L=l.current,B=L.palette;return(typeof B=="string"?B:B?.[M?"dark":"light"])??L.color??L.ink},v=()=>String(cn(l.current.opacity,l.current.preset.opacity??1,0,1)),w=()=>!!(l.current.reducedMotion??Er()),n=M=>{let L=null;if(L=l.current.preset.mount({host:e,kit:l,settings:d,ink:x,reducedMotion:()=>l.current.reducedMotion,onFail:()=>{c===L&&(c=null)}}),!L)return null;let B=L.canvas.style;return M&&(B.opacity="0",B.transition="opacity 320ms cubic-bezier(.16, 1, .3, 1)",L.canvas.offsetWidth),B.opacity=v(),s&&L.pause(),L},b={position:e.style.getPropertyValue("position"),isolation:e.style.getPropertyValue("isolation")},H=(M,L)=>{L?e.style.setProperty(M,L):e.style.removeProperty(M)},F=!1,X=M=>{F=!0,M.destroy(),c&&!f&&(typeof getComputedStyle=="function"&&getComputedStyle(e).position==="static"&&e.style.setProperty("position","relative"),e.style.setProperty("isolation","isolate"))},oe=M=>{if(f||!M||typeof M.mount!="function"||M===l.current.preset)return;l.current=a({...l.current,preset:M});let L=c;c=n(!!L&&!w()),L&&(B=>{if(w())return void X(B);B.canvas.style.transition="opacity 320ms cubic-bezier(.16, 1, .3, 1)",B.canvas.style.opacity="0";let te={run:B,timer:setTimeout(()=>{m.delete(te),X(B)},340)};m.add(te)})(L)};return c=n(!1),{get supported(){return!!c&&!f},get field(){return f?null:c?.field??null},get preset(){return l.current.preset},update(M){if(f||!M)return;let{preset:L,...B}=M;"poster"in B&&(o=B.poster),l.current=a(wo(l.current,B)),B.poster&&l.current.poster&&go(l,B.poster),L&&L!==l.current.preset?oe(L):c&&(c.canvas.style.opacity=v(),c.refresh())},play(){!f&&s&&(s=!1,c?.play())},pause(){f||(s=!0,c?.pause())},setPreset:oe,destroy(){if(!f){f=!0;for(let M of m)clearTimeout(M.timer),M.run.destroy(),F=!0;m.clear(),c?.destroy(),c=null,F&&(H("position",b.position),H("isolation",b.isolation)),vo(l)}}}}function Wa(e,r,t=!1){let o=e.clear;return typeof o=="function"||Array.isArray(o)?{rects:o,...e.clearMap}:o?{element:o,...r}:t}function Va(e){let{host:r,layer:t="under",kit:o}=e;if(typeof document>"u")return null;let a=`position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:${t==="under"?-1:"auto"}`;if(!Aa())return o?.current.poster&&!e.ownPoster&&xo(r,o.current.poster,a,o),null;let l=Ha(),c=document.createElement("canvas");getComputedStyle(r).position==="static"&&l.set(r,"position","relative"),t==="under"&&l.set(r,"isolation","isolate"),c.dataset.asciiKit="",c.setAttribute("style",a),r.appendChild(c);let s=Mo(r),f=!1,m=()=>{let X=e.reducedMotion();return X===!0?{speed:0,drift:0,respectReducedMotion:!0}:{respectReducedMotion:X!==!1}},d=()=>$n(e.ink(s),r,s?"#d8d6cf":"#1d1d1b")??"#888888",x=Na({host:r,canvas:c,kit:o,place:a,ownPoster:e.ownPoster,glyphs:e.glyphs,source:e.source??null,options:()=>({...fo({...yo,...e.look(s)},ho(o)),...m(),ink:d(),interactionTarget:r,label:e.label??""}),onMount:(X,oe)=>{e.label||(oe.removeAttribute("role"),oe.removeAttribute("aria-label"),oe.setAttribute("aria-hidden","true")),e.onMount?.()},onRelease:e.onRelease,onFail:()=>{F(),e.onFail?.()}}),v=x.field,w=!1,n=()=>{f||(s=Mo(r),v.update({...fo({...yo,...e.look(s)},ho(o)),...m(),ink:d()}))},b=()=>{w=!1,n()},H=ma(()=>{w||f||(w=!0,fr(b))});function F(){f||(f=!0,w&&dr(b),H(),x.destroy(),l.restore())}return x.start(),x.failed?(F(),null):{field:v,get canvas(){return x.canvas},get live(){return x.live},dark:()=>s,still:()=>!!(e.reducedMotion()??Er()),refresh:n,destroy:F}}var Zi=(e,r)=>e.cursor===!1?"none":typeof e.cursor=="string"?e.cursor:r;function es(e,r,t,o){let a=null;if(a=Va({host:e.host,kit:e.kit,layer:"under",glyphs:o&&(()=>o(e.settings())),look:c=>{let s=e.settings();return{...r(s,c),...s.look}},ink:c=>e.ink(c)??(c?t.dark:t.light),reducedMotion:e.reducedMotion,onFail:()=>{a=null,e.onFail()}}),!a)return null;let l=a.canvas;return{get field(){return a?.field??null},get canvas(){return a?.canvas??l},refresh(){a?.refresh()},play(){a?.field.play()},pause(){a?.field.pause()},destroy(){a?.destroy(),a=null}}}var Ya=()=>typeof innerWidth=="number"&&innerWidth<760,ts={light:"#86847e",dark:"#7c7a74"},$a={light:"#8f8d86",dark:"#64625d"},ns=(e,r)=>e.mark??(e.charset||e.look?.charset?"glyph":r),ja=e=>({font:'"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace',fontWeight:400,cellSize:e.cellSize,cellAspect:.62,glyphScale:.86}),rs=e=>({cellSize:e.cellSize,cellAspect:1,dotScale:.68}),os={x:.18,y:.2,width:.64,height:.6,feather:.3,shape:"ellipse"};function kr(e){let{scene:r,charset:t,hover:o,middle:a=os,feather:l=.3,graphite:c=ts}=e,s=e.mark??"glyph";return{id:e.id,name:e.name,description:e.description,cellSize:e.cellSize,speed:e.speed??1,cursor:e.cursor??!0,opacity:e.opacity,mount(f){let m=es(f,(v,w)=>{let n=ns(v,s);return{scene:r,color:"ink",shade:0,background:"transparent",vignette:0,speed:v.speed,maxPixelRatio:2,levels:"none",blend:"on",...n==="dot"?{mark:"dot",...rs(v)}:{mark:"glyph",charset:v.charset??t,...ja(v)},hover:Zi(v,o),lantern:{radius:.14,strength:.45,trail:.8,follow:9},trail:{strength:.8,radius:.35},fluid:{radius:.09,refraction:.03,glow:.6},clear:Wa(v,{padding:0,feather:l,shape:"ellipse"},a),...e.tune?.(v,w)}},c,s==="dot"?v=>({...ja(v),charset:t}):void 0);if(!m||!e.extra)return m;let d=e.extra(f,m),x=m.destroy.bind(m);return Object.assign(m,{destroy(){d(),x()}})}}}var Eo=kr({id:"constellation",name:"Constellation",description:"Points wander and neighbours close enough are linked by fine lines that come and go.",cellSize:11,scene:"constellation",charset:" .\xB7:+*#",hover:"lantern",tune:()=>({blend:"off"})});var ko=kr({id:"swell",name:"Swell",description:"A fine grid that swells in slow rolling waves, quiet in the middle. Dots by default, or characters.",cellSize:10,opacity:.6,scene:"swell",mark:"dot",charset:" .:-=+*#",hover:"lantern",graphite:$a,tune:()=>({scale:Ya()?1.5:1,contrast:.62,brightness:-.19,blend:"auto",lantern:{radius:.12,strength:.5,trail:1,follow:8},trail:{strength:.7,radius:.35}})});var as={swell:{preset:ko},constellation:{preset:Eo,cursor:"lantern"}},Ka={light:"swell",dark:"swell"},Qa={light:"#ebd5e1",dark:"#A675F0"},is=.6,Ja=document.getElementById("asciify-bg");Ja&&ss(Ja);function ss(e){let r=document.documentElement,t=()=>r.dataset.theme==="dark"||document.body.classList.contains("dark"),o=()=>getComputedStyle(r).getPropertyValue("--ascii-ink").trim()||(t()?Qa.dark:Qa.light),a=()=>as[t()?Ka.dark:Ka.light],l=document.querySelector(e.dataset.clear||"")||void 0,c=null,s=null,f=!1,m=o(),d=()=>bo(e,{...a(),clear:l,palette:m,opacity:is});try{c=d()}catch(B){return console.warn("[asciify] background failed to start:",B),L()}let x=()=>{let B=t();r.classList.toggle("dark",B),r.style.colorScheme=B?"dark":"light";let te=o();if(!(!c||te===m)){m=te,c.destroy?.();try{c=d(),f&&c.pause?.()}catch(Te){console.warn("[asciify] restart after theme switch failed:",Te),c=null,L()}}};if(x(),s=new MutationObserver(x),s.observe(r,{attributes:!0,attributeFilter:["data-theme"]}),s.observe(document.body,{attributes:!0,attributeFilter:["class"]}),c&&c.supported===!1)return c.destroy?.(),L();let v=e.dataset.fade==="true",w=matchMedia("(prefers-reduced-motion: reduce)"),n=()=>window.innerHeight*.6,b=!1,H=()=>{b=!1;let B=v?Math.min(1,Math.max(0,window.scrollY/n())):0;e.style.opacity=String(1-B),e.style.filter=w.matches||B===0?"":`blur(${(B*10).toFixed(1)}px)`;let te=B>=1;e.style.visibility=te?"hidden":"",te&&!f?(c.pause?.(),f=!0):!te&&f&&(c.play?.(),f=!1)},F=()=>{b||(b=!0,requestAnimationFrame(H))};v&&(window.addEventListener("scroll",F,{passive:!0}),window.addEventListener("resize",F,{passive:!0})),H(),setTimeout(()=>e.classList.add("is-live"),450);let X=B=>{B.persisted?(c.pause?.(),f=!0):M()},oe=B=>{B.persisted&&(f=!1,H(),f||c.play?.())};window.addEventListener("pagehide",X),window.addEventListener("pageshow",oe);function M(){window.removeEventListener("scroll",F),window.removeEventListener("resize",F),window.removeEventListener("pagehide",X),window.removeEventListener("pageshow",oe),s.disconnect(),c.destroy?.(),c=null}function L(){s?.disconnect(),e.remove()}window.__asciifyBg={destroy:M}}
