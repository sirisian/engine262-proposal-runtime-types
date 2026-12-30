import { expect, test } from 'vitest';
import { fixture, mount } from './driver.mts';
import { panel } from './panels.mts';

const captured = `const render=()=>@jsx {
  <panel>
    @if (enabled) @persist {
      <input value={label} change={update} />;
    } else { <empty />; }
    @match (mode) {
      when "read": @persist { <title>{label}</title>; }
      when _: <other />;
    };
    @for (const r of rows) @key(r.id) {
      <button text={r.text} incarnation={r.generation} placement={r.place} click={()=>choose(r)} />;
    }
    <Widget data={update} />
  </panel>;
};`;

const expanded = `
  const site=(type,children=[])=>({root:{type,children,constants:{},attrSlots:[]}});
  const leaf=(type,count)=>({root:{type,children:[],constants:{},attrSlots:Array.from({length:count},(_,i)=>i)}});
  const root=site("panel",[0,1,2,3].map(slotIndex=>({slotIndex})));
  const field=leaf("input",2),empty=site("empty"),title=site("title",[{slotIndex:0}]),other=site("other"),button=leaf("button",4);
  const render=()=>jsxTemplate(root,
    jsxCreate("if",{when:()=>enabled,persist:[true,false],children:[
      ()=>jsxTemplate(field,jsxAttr("value",()=>label),jsxAttr("change",()=>update)),()=>jsxTemplate(empty)]}),
    jsxCreate("match",{on:()=>mode,persist:[true,false],children:[[
      [x=>x==="read",()=>jsxTemplate(title,jsxEscape(()=>label))],[()=>true,()=>jsxTemplate(other)]]]}),
    jsxCreate("for",{items:()=>rows,key:r=>r.id,children:[r=>jsxTemplate(button,
      jsxAttr("text",()=>r.text),jsxAttr("incarnation",()=>r.generation),jsxAttr("placement",()=>r.place),
      jsxAttr("click",()=>()=>choose(r)))]}),
    jsxCreate(Widget,{data:jsxAttr("data",()=>update)}));`;

for (const [kind, code] of [['expanded', expanded], ['captured', captured]]) {
  test(kind + ' shares sites only, suspends failed siblings and updates equal-looking controls before paint', () => {
    const h = panel('', `let enabled=true,mode="read",label="A";
      const row=(id,n,generation,place)=>({id,text:"same",n,generation,place});
      const rows=[row("x",1,0,0)];
      const choose=r=>out.push(r.n);
      const update=s=>{label=s};
      const Widget=props=>typeof props.data;
      ${code}
      let reenter=false;
      globalThis.one=mountUI(render,owner=>{if(reenter){reenter=false;owner.nodes("button")[0].events.click()}},
        e=>out.push("one "+e.name));
      globalThis.two=mountUI(render);
      globalThis.toggle=()=>{enabled=!enabled;mode=enabled?"read":"other"};
      globalThis.replace=(n,g,p)=>{rows[0]=row("x",n,g,p)};
      globalThis.reenter=()=>{reenter=true;replace(2,0,0)};
      globalThis.collide=()=>rows.push(row("x",0,0,0));globalThis.repair=()=>rows.pop();`, '', kind === 'captured');
    expect(h.sample('String(one.error)')).toBe('undefined');
    h.command(`globalThis.first=one.nodes("input")[0];globalThis.old=first.events.change;
      globalThis.title=one.nodes("title")[0];globalThis.b=one.nodes("button")[0];globalThis.send=b.events.click;`);
    expect(h.sample('[one.root.site===two.root.site,one.root===two.root,one.listeners,one.nodes("#text").map(n=>n.props.text),out]'))
      .toEqual([true, false, 2, ['A', 'function'], []]);
    h.command('old("B");toggle()');
    h.drain();
    expect(h.sample('[old("obsolete"),one.listeners,one.nodes("input").length]')).toEqual([false, 1, 0]);
    h.command('toggle();reenter()');
    h.drain();
    expect(h.sample('[first===one.nodes("input")[0],first.props.value,title===one.nodes("title")[0],old("obsolete"),out]'))
      .toEqual([true, 'B', true, false, [2]]);
    h.command('two.close();send();replace(3,1,0)');
    h.drain();
    expect(h.sample('[send(),two.listeners,b===one.nodes("button")[0],out]')).toEqual([false, 0, true, [2, 2]]);
    h.command('globalThis.current=b.events.click;replace(4,1,1)');
    h.drain();
    expect(h.sample('current()')).toBe(false);
    h.command('globalThis.retired=b.events.click;collide()');
    h.drain();
    expect(h.sample('[one.root,one.listeners,retired(),out]')).toEqual([null, 0, false, [2, 2, 'one TypeError']]);
    h.command('repair()');
    h.drain();
    expect(h.sample('[one.listeners,retired(),one.nodes("button")[0]===b]')).toEqual([2, false, false]);
    h.command('one.close()');
    expect(h.errors).toEqual([]);
  });
}

test('moving between parents or changing site creates a distinct instance', () => {
  const h = panel('', `const site={root:{type:"item",constants:{},children:[],attrSlots:[]}};
    let left=true,current=site;
    const region=on=>jsxCreate("for",{items:()=>on?[1]:[],key:x=>x,children:[()=>jsxTemplate(current)]});
    globalThis.ui=mountUI(()=>[region(left),region(!left)]);
    globalThis.move=()=>{left=false};globalThis.switchSite=()=>{current={root:{...site.root}}};`, '', false);
  h.command('globalThis.a=ui.nodes("item")[0];move()');
  h.drain();
  h.command('globalThis.b=ui.nodes("item")[0];switchSite()');
  h.drain();
  expect(h.sample('[a===b,b===ui.nodes("item")[0]]')).toEqual([false, false]);
});

test('the native layout trace runs with language scheduling and simulated focus', () => {
  const h = mount(`globalThis.demo=controlsTrace(effect,view,null,
    (owner,node,start,end)=>owner.select(node,start,end),
    (owner,node)=>node.type==="input"?[owner.focus.node===node,owner.focus.start,owner.focus.end]:[owner.focus.node===node]);`,
  fixture('layout.js.txt') + '\n' + fixture('render-trace.js.txt'));
  h.drain();
  for (const action of ['start', 'replace', 'hide', 'revoke', 'close']) {
    expect(h.sample('String(demo.panel.error)')).toBe('undefined');
    h.command(`demo.${action}()`);
    h.drain();
  }
  expect(h.sample('demo.log')).toEqual([
    [3, true, 1, 2, 'recent/B', 4], [true, '190', true, 1, 2, 3],
    ['B', '', true, 2], ['recent/B', true, 3], false, ['', 'B', 1], [false, 0, 'B', 1],
  ]);
  expect(h.errors).toEqual([]);
});

test('a title staged before revocation cannot reach the owner, including via a shared index', () => {
  const h = mount(`const row={id:1, title:"old",allowed:true};const a=[row];
    const visible=view(a).indexBy(x=>x.id).filter(x=>x.allowed);
    let request=0;
    effect(()=>request,v=>{if(v===1)row.allowed=false});
    effect(()=>visible.map(x=>x.title).at(0)??"hidden",s=>out.push(s));
    globalThis.go=()=>{request=1;row.title="secret"};`);
  h.drain();
  h.command('go()');
  h.drain();
  expect(h.sample()).toEqual(['old', 'hidden']);
});

test('a promoted segment keeps its node, updates its consumed position and releases hidden props', () => {
  const h = panel('', `
    const winner={id:"A",text:"same",value:1}, next={id:"A",text:"same",value:2}, b={id:"B",text:"other",value:3};
    const pinned=[winner], catalog=[b,next];
    const q=renderView(pinned).concat(catalog).distinctBy(r=>r.id);
    const read=()=>jsxCreate("for",{items:()=>q,key:r=>r.id,children:[r=>jsxCreate("button",{
      text:jsxAttr("text",()=>r.text),click:jsxAttr("click",()=>()=>out.push(r.value,q.snapshot().indexOf(r)))})]});
    globalThis.ui=mountUI(read);globalThis.unpin=()=>pinned.pop();globalThis.old=()=>{winner.text="retired"};
    globalThis.current=()=>{next.text="fresh"};`, '', false);
  h.command('globalThis.button=ui.nodes("button")[0];globalThis.action=button.events.click;action();unpin()');
  h.drain();
  h.command('action();old()');
  h.drain();
  expect(h.sample('[button===ui.nodes("button")[1],button.props.text,ui.frames,out]')).toEqual([true, 'same', 2, [1, 0, 2, 1]]);
  h.command('current()');
  h.drain();
  expect(h.sample('button.props.text')).toBe('fresh');
  h.command('ui.close()');
});

test('overlapping keyed projections retain focus and commands only for surviving occurrences', () => {
  const h = panel('', `
    const rows=[{id:1},{id:2},{id:3}];
    const cards=renderView(rows).map(row=>({row}));
    const picked=cards[1];
    const draw=page=>@jsx {
      <panel>
        @for (const card of page) @key(card) {
          <button text={card.row.id} click={()=>out.push(card===picked,card.row.id)} />;
        }
      </panel>;
    };
    const first=cards.take(2),second=cards.window(1,2);
    globalThis.a=mountUI(()=>draw(first));globalThis.b=mountUI(()=>draw(second));
    globalThis.move=()=>{rows.reverse();rows[1].id=42};
    globalThis.remove=()=>rows.splice(1,1,rows[1]);
    globalThis.current=()=>picked===cards[1];
  `);
  h.command(`globalThis.left=a.nodes("button")[1];globalThis.right=b.nodes("button")[0];
    globalThis.click=right.events.click;globalThis.old=left.events.click;
    b.select(right,0,0);a.close();move()`);
  h.drain();
  expect(h.sample('[old(),current(),right===b.nodes("button")[0],b.focus.node===right,right.props.text,click(),out]'))
    .toEqual([false, true, true, true, 42, 2, [true, 42]]);
  h.command('remove()');
  h.drain();
  expect(h.sample('[current(),click(),b.focus,right===b.nodes("button")[0],b.listeners]')).toEqual([false, false, null, false, 2]);
  h.command('b.close()');
  expect(h.sample('[a.listeners,b.listeners]')).toEqual([0, 0]);
  expect(h.errors).toEqual([]);
}, 120000);
