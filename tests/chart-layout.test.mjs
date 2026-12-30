import test from 'node:test'
import assert from 'node:assert/strict'
import {chartAxis, chartLayout} from '../src/chartLayout.ts'

function series(key,...values) {
  return {key,unit:key,points:values.map(value=>({value}))}
}

test('small, large and imported rep counts stay on a bounded whole-number scale',()=>{
  assert.deepEqual(chartAxis(series('reps',25),false).ticks,[0,5,10,15,20,25,30])
  for (const max of [1,2,4,7,8,10,12,25,50,100,119,120,121,999,10000,1000000]) {
    for (const bars of [true,false]) {
      const axis=chartAxis(series('reps',1,max),bars)
      assert.ok(axis.top>max && axis.bottom===0)
      assert.ok(axis.ticks.length>=5 && axis.ticks.length<=8)
      assert.ok(axis.ticks.every((n,i,a)=>Number.isInteger(n) && (!i || n>a[i-1])))
      assert.equal(new Set(axis.ticks.map(axis.label)).size,axis.ticks.length)
    }
  }
})

test('time, very long duration, constant weight and zero values retain their scale and units',()=>{
  const time=chartAxis(series('pace',60,90),false)
  assert.equal(time.label(90),'1:30')
  const long=chartAxis(series('duration',360000),true)
  assert.equal(long.label(360000),'100')
  assert.equal(long.unit,'h')
  for(const bars of [true,false]) {
    for (const value of [0,55]) {
      const axis=chartAxis(series('weight',value,value),bars)
      assert.ok(axis.bottom<=value && axis.top>value)
      assert.equal(axis.ticks.length,5)
      if (bars) assert.equal(axis.bottom,0)
    }
  }
})

test('panning keeps only a screenful and the connecting neighbors for 1,000 paired sessions',()=>{
  for (const width of [252,318,680,1160]) {
    for (const bars of [false,true]) {
      const frame=chartLayout(1000,width,true,bars)
      const {left,right,step,track,windowAt,reveal}=frame
      assert.equal(windowAt(-10).x(0),left)
      assert.equal(windowAt(track).x(999),right)
      // A jump, swipe or arrow navigation can reach every session without gaps.
      let offset=0
      for(let i=999;i>=0;i--) {
        offset=reveal(i,offset)
        const {start,end,x}=windowAt(offset)
        assert.ok(start<=i && i<end && x(i)>=left && x(i)<=right)
        assert.ok(end-start<=Math.ceil((right-left)/step)+4)
        if(start>0) assert.ok(x(start)<left)
        if(end<1000) assert.ok(x(end-1)>right)
      }
      const middle=windowAt(356.5)
      assert.ok(middle.x(middle.start)<left)
      assert.ok(middle.x(middle.end-1)>right)
    }
  }
})

test('short histories fit without scrolling and the single workout is centered',()=>{
  const one=chartLayout(1,330,false,false)
  assert.equal(one.track,330)
  assert.equal(one.windowAt(0).x(0),(one.left+one.right)/2)
  const few=chartLayout(4,600,true,true)
  assert.equal(few.track,600)
  assert.equal(few.reveal(3,3000),0)
  assert.equal(few.windowAt(0).x(3),few.right)
})

test('fractional spacing at phone and desktop widths keeps the last tap target inside the chart',()=>{
  for (const dual of [true,false]) {
    for (const width of [252,320,375,442,540,621,948,1088]) {
      for (let count=2;count<=38;count++) {
        const layout=chartLayout(count,width,dual,false)
        const offset=layout.reveal(count-1,0)
        assert.equal(layout.windowAt(offset).x(count-1),layout.right)
      }
    }
  }
})
