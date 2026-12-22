// Rebuild with three@0.180.0 and esbuild@0.25.10 installed locally:
// npx esbuild jar.mjs --bundle --minify --outfile=jar.min.js
import { WebGLRenderer, Scene, Group, OrthographicCamera, Mesh, LatheGeometry,
  Vector2, ShaderMaterial, CanvasTexture, RingGeometry, DoubleSide } from 'three'

// Render only on scroll or resize. The original product photos remain the fallback.
window.createHaloJar = canvas => {
  const gl = canvas.getContext('webgl2', {alpha:true, antialias:true})
  if (!gl) return
  const renderer = new WebGLRenderer({canvas, context:gl, alpha:true, antialias:true})
  const scene = new Scene()
  const camera = new OrthographicCamera(-1.4,1.4,1.89,-1.89,.1,20)
  camera.position.z = 6
  const body = new Group(), lid = new Group()
  scene.add(body,lid)

  const label = document.createElement('canvas')
  label.width = 1536
  label.height = 768
  const ctx = label.getContext('2d')
  ctx.textAlign = 'center'
  ctx.fillStyle = '#392318'
  ctx.font = '110px Georgia, serif'
  ctx.fillText('H A L O   S K I N',768,310)
  ctx.font = '47px Georgia, serif'
  ctx.fillText('Barrier Cream',768,430)
  ctx.font = '26px Arial'
  ctx.fillText('5 0  m l    /    1 . 7  f l  o z',768,607)
  ctx.strokeStyle = '#aa762e'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.ellipse(768,173,110,25,-.15,0,Math.PI*2)
  ctx.stroke()
  const ink = new CanvasTexture(label)
  ink.anisotropy = 4

  // Studio softboxes reflected in the brushed lid and satin ceramic.
  const shader = kind => new ShaderMaterial({
    side:DoubleSide,
    uniforms:{label:{value:ink},kind:{value:kind}},
    vertexShader:`
      varying vec3 n,p;
      void main(){
        n = normalMatrix * normal;
        p = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n,p;
      uniform sampler2D label;
      uniform int kind;
      float soft(float x,float w){return exp(-x*x/(w*w));}
      void main(){
        vec3 N = normalize(n);
        vec3 L = normalize(vec3(-.7,.8,.6));
        float light = dot(N,L);
        float shine = max(0., dot(N,normalize(L+vec3(0.,0.,1.))));
        float angle = atan(p.x,p.z);
        float grain = fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.545);
        vec3 c;
        if(kind==1){
          float x = N.x + .19*N.y;
          float strip = .45*soft(x+.53,.31)+.18*soft(x+.58,.07)
            +.4*soft(x-.72,.24)-.18*soft(x-.23,.25);
          float gold = .54+strip+.1*light+.16*N.y;
          gold += .014*sin(angle*1900.)+.05*sin(3.*angle);
          c = mix(vec3(.26,.115,.045),vec3(1.,.80,.51),gold);
          c += vec3(.1,.20,.35)*smoothstep(.81,1.22,gold);
          c += .27*pow(shine,36.)+.15*soft(N.y-.48,.08);
          c -= .12*smoothstep(.185,.21,abs(p.y));
          if(abs(N.y)>.97) c = mix(vec3(.66,.39,.20),vec3(1.,.86,.62),.55-.38*p.x+.12*p.z);
          if(p.y>.209){
            float halo=length(vec2(p.x/.44,p.z/.21));
            c+=.16*soft(halo-1.04,.044)-.19*soft(halo-1.,.04);
          }
        } else if(kind==2){
          c = vec3(1.,.955,.88)*(.78+.24*light)+.24*pow(shine,25.);
          c -= .17*smoothstep(.63,.826,length(p.xy));
        } else {
          c = vec3(.895,.795,.732)+vec3(.16,.19,.21)*light;
          c += .055*soft(N.x+.63,.25)+.14*pow(shine,30.);
          c -= .09*soft(p.y-.52,.055)+.12*soft(p.y+.55,.045);
          if(kind==0 && abs(angle)<1.15){
            vec4 mark=texture2D(label,vec2(angle/2.3+.5,p.y+.5));
            c=mix(c,mark.rgb,mark.a*.84);
          }
          if(kind==3)c-=.07;
        }
        gl_FragColor=vec4(c+(grain-.5)*.016,1.);
      }`
  })
  function lathe(parent, points, kind) {
    const shape = new LatheGeometry(points.map(([r,y])=>new Vector2(r,y)),160)
    parent.add(new Mesh(shape,shader(kind)))
  }
  lathe(body,[[0,-.55],[.88,-.55],[.94,-.546],[.977,-.53],[.996,-.50],
    [1,-.46],[1,.47],[.995,.50],[.975,.52],[.94,.53],[.84,.53]],0)
  lathe(body,[[.89,.52],[.89,.652],[.88,.669],[.83,.669],[.81,.65],[.81,.52]],3)
  for(const y of [.555,.605])lathe(body,[[.89,y],[.908,y+.009],[.908,y+.022],[.89,y+.031]],0)
  lathe(lid,[[0,-.21],[.96,-.21],[.99,-.203],[1,-.19],[1,.18],[.994,.197],
    [.978,.207],[.95,.21],[0,.21]],1)

  // Raised spiral ridges taper smoothly into the rim.
  const cream = new RingGeometry(.0001,.822,160,80)
  const vertices = cream.attributes.position
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i), y=vertices.getY(i)
    const r=Math.hypot(x,y)/.822
    const swirl=Math.sin(3*Math.atan2(y,x)+10*r)
    vertices.setZ(i,(1-r)*(.085+.045*Math.exp(-10*r*r)+.06*swirl*Math.min(1,r*7)))
  }
  cream.computeVertexNormals()
  const fill = new Mesh(cream,shader(2))
  fill.rotation.x = -Math.PI/2

  body.add(fill)

  function ease(value){
    const t = Math.max(0,Math.min(value,1))
    return t*t*(3-2*t)
  }
  function draw(t){
    const turn = ease(t/1.25)
    const lift = ease((t-.46)/.86)
    const reveal = ease((t-.8)/1.04)
    const twist = ease((t-.14)/.78)
    const pitch = .135 + .42*reveal
    body.position.y = -.18-.39*lift
    body.rotation.set(pitch,-.25+turn*6.64+.26*reveal,-.105*Math.sin(turn*Math.PI),'ZXY')
    lid.rotation.copy(body.rotation)
    lid.rotation.y -= twist*4.65
    lid.position.set(0,.748+.04*twist,0).applyEuler(body.rotation).add(body.position)
    lid.position.y += lift*.95
    lid.position.x += .13*lift
    lid.rotation.x -= .37*lift
    lid.rotation.z += .105*lift
    fill.position.y = .585 + .035*lift
    canvas.parentElement.style.setProperty("--lift",lift)
    renderer.render(scene,camera)
  }
  return {draw,resize(){
    const width=Math.min(1280,Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2)))
    renderer.setSize(width,Math.round(width*1.35),false)
  }}
}
