import {Component, Input, ElementRef, AfterViewInit, inject} from '@angular/core';

const paths: Record<string,string> = {
  folder:'M3 5h7l2 3h9v12H3zM3 10h18',
  memory:'M12 5 3 10l9 5 9-5-9-5ZM3 14l9 5 9-5M3 18l9 5 9-5M12 1v4',
  export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  panel:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M9 4v16',
  plus:'M12 5v14M5 12h14',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z',
  star:'M12 1C13 9 15 11 23 12 15 13 13 15 12 23 11 15 9 13 1 12 9 11 11 9 12 1Z',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  close:'M6 6l12 12M6 18 18 6',
  lock:'M6 10h12q1 0 1 1v8q0 1-1 1H6q-1 0-1-1v-8q0-1 1-1M8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  send:'M12 20V4m-7 7 7-7 7 7',
  stop:'M6 6h12v12H6z',
  idea:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4',
  plan:'M3 6l2 2 4-5M12 6h9M3 15l2 2 4-5M12 15h9',
  code:'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  pen:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M4 20h16',
  copy:'M9 9h11v12H9zM5 16H3V3h11v2',
  retry:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  down:'M6 9l6 6 6-6',
  trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  check:'M4 12l5 5L20 6',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m0 14v3m-6-3v3M2 9h3m-3 6h3m14 0h3m-3-6h3'
};

@Component({selector:'ae-icon',standalone:true,template:`
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path [attr.d]="path"/>
</svg>`})
export class Icon {
  @Input() name = '';
  get path() { return paths[this.name]; }
}

@Component({selector:'ae-wave',standalone:true,template:'<canvas width="1120" height="360" aria-hidden="true"></canvas>'})
export class Wave implements AfterViewInit {
  private el = inject<ElementRef<HTMLElement>>(ElementRef);
  ngAfterViewInit() {
    const ctx = this.el.nativeElement.querySelector('canvas')!.getContext('2d')!;
    ctx.scale(2,2);
    const color = ctx.createLinearGradient(0,0,560,0);
    ['#727eff00','#7389ff','#a393ff','#dfbeff','#9f80ff','#69ccff','#72dfff00']
      .forEach((value,i)=>color.addColorStop(i/6,value));
    ctx.strokeStyle = ctx.fillStyle = color;
    for (let j=0;j<=60;j++) {
      const t=j/60;
      ctx.beginPath();
      for(let x=0;x<=560;x+=2) {
        const a=(x-280)/280;
        const envelope=Math.exp(-3.3*a*a);
        const y=90+envelope*(58*Math.sin(a*7+t*3.8-1.6)+19*Math.sin(a*12-t*2+1));
        ctx.lineTo(x,y);
        if ((x+j*2)%6===0) {
          ctx.globalAlpha=.54;
          ctx.fillRect(x,y,1,1);
        }
      }
      ctx.globalAlpha=.12+.42*Math.pow(Math.cos(t*Math.PI*3),8);
      ctx.lineWidth=.68;
      ctx.stroke();
    }
  }
}
