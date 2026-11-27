import openUrl from "./hand-art/stroke.webp?url";
import gripUrl from "./hand-art/grasp.webp?url";
import { strokeProfile } from "./hand-art/stroke-profile.ts";

type Rect={x:number;y:number;w:number;h:number};
type View=Rect & {width:number;height:number;handWidth:number};
type Pose={x:number;y:number;dt:number;pressure:number;altitude:number;tuck:number;angle:number};
type Grip={u:number;v:number;ty:number;slide:number};
type Point={x:number;y:number};

function canvas(w:number,h:number){
  const surface=document.createElement("canvas");
  surface.width=w;surface.height=h;
  return surface;
}

async function fabric(url:string){
  const img=new Image();
  img.src=url;await img.decode();
  const art=canvas(img.width,img.height);
  const g=art.getContext("2d")!;
  g.drawImage(img,0,0);
  const pixels=g.getImageData(0,0,art.width,art.height),d=pixels.data;
  for(let i=610*art.width*4;i<d.length;i+=4){
    if(!d[i+3])continue;
    const r=d[i],green=d[i+1],b=d[i+2];
    const weight=Math.min(1,Math.max(0,(b-r+2)/14));
    const l=.2126*r+.7152*green+.0722*b;
    d[i]+=(l*1.09+9-r)*weight;
    d[i+1]+=(l*.70+7-green)*weight;
    d[i+2]+=(l*.58+7-b)*weight;
  }
  g.putImageData(pixels,0,0);return art;
}

// Clip only the free part of each finger; pivot at its web, where it joins the palm.
function separate(art:HTMLCanvasElement){
  const palm=canvas(art.width,art.height),ctx=palm.getContext("2d")!;
  ctx.drawImage(art,0,0);
  const cuts=strokeProfile.gaps;
  const parts=strokeProfile.fingers.map((f,i)=>{
    const end=strokeProfile.webY[i];
    const outline=i===4?strokeProfile.thumb:cuts.map(row=>[i===0?0:row[i],row[0]])
      .concat(cuts.map(row=>[i===3?535:row[i+1],row[0]]).reverse());
    const path=new Path2D();
    outline.forEach(([x,y],j)=>j?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
    const tile=canvas(540,end+1),g=tile.getContext("2d")!;
    g.clip(path);g.drawImage(art,0,0);
    ctx.save();ctx.clip(path);ctx.clearRect(0,0,540,end-1);ctx.restore();
    const t=(end-f.tip[1])/(f.m[1]-f.tip[1]);
    return {tile,pivot:{x:f.tip[0]+t*(f.m[0]-f.tip[0]),y:end},tip:f.tip};
  });
  return {palm,parts};
}

export async function loadPetHand(){
  const [open,closed]=await Promise.all([fabric(openUrl),fabric(gripUrl)]);
  const {palm,parts}=separate(open);
  const posed=canvas(open.width,open.height),ink=posed.getContext("2d")!;
  let center:Point={x:0,y:0},rotation=0,scale=1,blend=0,flex=0,bottom=0;
  const anchor=()=>({x:294+158*blend,y:339-135*blend});
  const project=(x:number,y:number)=>{
    const a=anchor(),dx=(x-a.x)*scale,dy=(y-a.y)*scale;
    return {x:center.x+Math.cos(rotation)*dx-Math.sin(rotation)*dy,
      y:center.y+Math.sin(rotation)*dx+Math.cos(rotation)*dy};
  };
  return {
    reset(){blend=rotation=flex=0;},
    pose(view:View,p:Pose,grip:Grip|null){
      const mix=1-Math.exp(-p.dt/.09);
      blend+=(Number(!!grip)-blend)*mix;
      flex+=((p.tuck*.075+p.pressure*.018)-flex)*mix;
      rotation+=((grip?.ty!==undefined?.24*grip.ty+.026*Math.tanh(grip.slide*4):p.angle)-rotation)*mix;
      scale=view.handWidth*.45/open.width*(1-.17*blend)*(1+.034*p.altitude);
      center=grip?{x:view.x+grip.u*view.w,y:view.y+grip.v*view.h}:{x:p.x,y:p.y};
      bottom=view.height;
      return [...parts.map(({tip,pivot},i)=>{
        const a=flex*(i-1.5)*.55,dx=tip[0]-pivot.x,dy=tip[1]-pivot.y;
        return project(pivot.x+.90*(Math.cos(a)*dx-Math.sin(a)*dy),pivot.y+.90*(Math.sin(a)*dx+Math.cos(a)*dy));
      }),center];
    },
    draw(g:CanvasRenderingContext2D){
      if(blend<.999){
        ink.clearRect(0,0,posed.width,posed.height);
        parts.forEach(({tile,pivot},i)=>{
          ink.save();ink.translate(pivot.x,pivot.y);ink.rotate(flex*(i-1.5)*.55);
          ink.drawImage(tile,-pivot.x,-pivot.y);ink.restore();
        });
        ink.drawImage(palm,0,0);
      }
      const a=anchor();
      const layer=(image:HTMLCanvasElement,weight:number)=>{
        if(weight<.001)return;
        g.save();g.globalAlpha*=weight;
        g.translate(center.x,center.y);g.rotate(rotation);g.scale(scale,scale);g.translate(-a.x,-a.y);
        // Continue the fabric in its natural direction until both corners clear the frame.
        const edge=Math.min(project(0,image.height).y,project(image.width,image.height).y);
        const extra=Math.max(0,(bottom-edge+3)/(scale*Math.cos(rotation)));
        if(extra>0)g.drawImage(image,0,image.height-6,image.width,5,0,image.height-1,image.width,extra+2);
        g.drawImage(image,0,0);g.restore();
      };
      layer(posed,1-blend);layer(closed,blend);
    }
  };
}
export type PetHand=Awaited<ReturnType<typeof loadPetHand>>;
