import { TailRibbon } from "./tail-ribbon.ts";
import shapes from "./tail-shapes.json";

const clamp=(x:number,min=0,max=1)=>Math.max(min,Math.min(max,x));
const smooth=(x:number)=>{const t=clamp(x);return t*t*(3-2*t);};
const follow=(dt:number,tau:number)=>-Math.expm1(-dt/tau);
type Point={x:number;y:number};

// All distances are fractions of photograph width, also on the vertical axis.
export class PetTail {
  readonly image=new Image();
  readonly rest:Point[];
  readonly nodes:Point[];
  private lengths:number[]=[];
  private restAngle:number[]=[];
  private angles:number[]=[];
  private speed:number[]=[];
  private widths:number[]=[];
  private arc:number[]=[0];
  private radius:number;
  private grip:{x:number;y:number;index:number;initialX:number;angles:number[];pressure:number}|null=null;
  private releaseAge=10;
  private delay=0;
  private curlDuration=1.30;
  private closure=0;
  private slide=0;
  private travel=this.angles.map(()=>0);
  private static ribbon:TailRibbon;
  private releaseAngles:number[]=[];
  private grasp=0;
  private blocked=false;
  private cat:boolean;
  private curlSide=1;

  constructor(look:string) {
    this.cat=!["shiba","brown","tan"].includes(look);
    const shape=shapes[look as keyof typeof shapes];
    this.rest=shape.points.map(([x,y])=>({x,y}));
    this.nodes=this.rest.map(p=>({...p}));
    this.radius=shape.radius;
    this.image.src=import.meta.env.BASE_URL+'overhead/tails/'+look+'.webp';
    for(let i=0;i<this.rest.length-1;i++) {
      const a=this.rest[i],b=this.rest[i+1],len=Math.hypot(b.x-a.x,b.y-a.y);
      this.lengths.push(len);this.arc.push(this.arc[i]+len);
      this.restAngle.push(Math.atan2(b.y-a.y,b.x-a.x));
    }
    if(this.cat && this.rest.at(-1)!.y<this.rest[0].y)this.curlSide=-1;
    this.angles=this.restAngle.map((a,i)=>a*this.direction(i));
    this.speed=this.angles.map(()=>0);
    this.widths=this.angles.map(()=>1);
    this.travel=this.angles.map(()=>0);
  }

  private direction(i:number){
    return 1+(this.curlSide-1)*smooth(this.arc[i]/.055);
  }

  get length(){return this.arc[this.arc.length-1];}

  get held(){return !!this.grip;}
  get contact(){
    if(!this.grip)return null;
    const index=Math.min(24,Math.floor(this.grip.index)),fraction=this.grip.index-index;
    const a=this.nodes[index],b=this.nodes[index+1];
    return {x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction,
      angle:Math.atan2(b.y-a.y,b.x-a.x),diameter:2*this.radius*this.widths[index],slide:this.slide,amount:this.closure};
  }

  nearest(x:number,y:number) {
    let distance=Infinity,index=0;
    this.nodes.forEach((n,i)=>{const d=Math.hypot(x-n.x,y-n.y);if(d<distance){distance=d;index=i;}});
    return {index,distance};
  }

  hit(x:number,y:number) {
    const {index,distance}=this.nearest(x,y);
    return index>=2 && distance<this.radius*.82;
  }

  touch(x:number,y:number,pressure:number) {
    const at=this.nearest(x,y);
    if(this.blocked) {if(!this.hit(x,y))this.blocked=false;return;}
    if(!this.grip && this.hit(x,y)) this.grip={x,y,index:at.index,initialX:x,angles:this.angles.slice(),pressure};
    if(!this.grip)return;
    if(x<this.nodes[0].x-.014){this.release();return;}
    this.grip.x=x;this.grip.y=y;this.grip.pressure=pressure;
    if(x>this.nodes[0].x+this.arc.at(-1)!+.028){this.release();this.blocked=true;}
  }
  release(){
    if(!this.grip)return;
    this.grip=null;this.releaseAngles=this.angles.slice();this.releaseAge=0;
    this.delay=Math.random()<.10?0:1.05+Math.random()*.55;
    if(this.cat && this.delay>0)this.curlSide=Math.random()<.5?-1:1;
    this.curlDuration=this.delay===0?1.30:1.44+.88*Math.random();
  }
  step(dt:number,time:number) {
    const grip=this.grip, length=this.arc.at(-1)!;
    this.releaseAge+=dt;
    this.closure+=((grip?1:0)-this.closure)*follow(dt,grip?.047:.055);
    this.grasp+=(this.closure-this.grasp)*follow(dt,grip?.061:.073);
    if(grip){
      const hit=this.nearest(grip.x,grip.y);
      const change=(hit.index-grip.index)*follow(dt,.029+.017*(1-this.grasp));
      grip.index+=change;
      this.slide+=(clamp(change*length/(25*dt),-.85,.95)-this.slide)*follow(dt,.057);
    }
    const yaw=grip?clamp(Math.atan2(grip.y-this.nodes[0].y,Math.max(.001,grip.x-this.nodes[0].x)),-Math.PI/12,Math.PI/12):0;
    for(let i=0;i<this.lengths.length;i++){
      const t=this.arc[i]/length, bend=smooth(this.arc[i]/.084);
      const delta=grip?(i-grip.index)*length/25:0;
      const pad=Math.exp(-(((delta+.007*Math.tanh(this.slide*4.4))/.044)**2));
      const edge=Math.exp(-(((Math.abs(delta)-.065)/.025)**2));
      let target=this.restAngle[i]*this.direction(i)+bend*.045*Math.sin(time*1.6-t*3);
      if(grip){
        const opened=smooth((grip.x-grip.initialX)/(.048+.074*(1-grip.index/25)));
        const weight=opened*bend*(1-.94*smooth((t-grip.index/25)/.44));
        target=grip.angles[i]+(yaw-grip.angles[i])*weight;
      }else if(this.releaseAngles.length){
        const curl=smooth(((this.releaseAge-this.delay)/this.curlDuration-.22*(1-t))/.78);
        target=this.releaseAngles[i]+(target-this.releaseAngles[i])*curl;
      }
      const rate=67-47*smooth((delta+.008)/.20)-17*smooth((-delta-.067)/.16);
      const error=this.angles[i]-target, velocity=this.speed[i]+rate*error, decay=Math.exp(-rate*dt);
      this.angles[i]=target+(error+velocity*dt)*decay;
      this.speed[i]=(this.speed[i]-rate*velocity*dt)*decay;
      const width=grip?1+this.grasp*(.065*edge-(.14+.10*grip.pressure)*pad):1;
      const slip=grip?.0048*Math.tanh(this.slide*4.4)*this.grasp*(pad+.45*edge):0;
      this.travel[i]+=(slip-this.travel[i])*follow(dt,grip?.065:.11);
      this.widths[i]+=(width-this.widths[i])*follow(dt,grip?(width<this.widths[i]?.043:.13):.106);
      const next=this.nodes[i+1],p=this.nodes[i];
      next.x=p.x+Math.cos(this.angles[i])*this.lengths[i];
      next.y=p.y+Math.sin(this.angles[i])*this.lengths[i];
    }
  }

  draw(g:CanvasRenderingContext2D,x:number,y:number,w:number) {
    if(!this.image.naturalWidth)return;
    PetTail.ribbon??=new TailRibbon();
    const surface=PetTail.ribbon.draw(this.image,this.nodes,this.widths,this.radius,this.travel,this.arc.at(-1)!);
    if(surface){g.drawImage(surface,x,y,w*surface.width/760,w*480/760);return;}
    const sw=this.image.width/this.lengths.length;
    for(let i=0;i<this.lengths.length;i++){
      const p=this.nodes[i],span=this.lengths[i]*w,r=this.radius*w*this.widths[i];
      g.save();g.translate(x+w*p.x,y+w*p.y);g.rotate(this.angles[i]);
      g.drawImage(this.image,i*sw,0,sw,this.image.height,-.45,-r,span+.9,2*r);
      g.restore();
    }
  }
}
