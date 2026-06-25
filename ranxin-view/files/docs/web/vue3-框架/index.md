---
title: Vue3-框架
date: 2025-01-01
tags: [前端, 技术]
category: web
summary: Vue3-框架
status: published
order: 6
---

#Vue3 相关代码学习 (含TS)

> 简单的学习

# Code And Application

> 代码 和 应用场景

---

### toRefs

> 将Reactive中的对象 内部全部变为ref响应式对象
此时 修改a和b或state1.a和state1.b的值会修改原数据

```javascript
const state = reactive({a:1,b:2})
// 得到一个包含多个 ref的对象
const state1 = toRefs(state);
// 得到多个ref变量
const { a,b } = toRefs(state);
```
---
### toRef
> 和上面基本一致，不同的是toRef是指定一个对象的某个值进行toRef
此时 修改a和b的值会修改原数据

```javascript
const state = reactive({a:1,b:2})
// 得到单个ref值 它们的关系和refs一样是互相绑定的
const a = toRef(state,'a');
const b = toRef(state,'b');
```
---
### shallowRef 和 shallowReactive
> 浅响应式对应ref和reactive方法
> 
> 区别在于shallowRef/shallowReactive只能操作第一次数据
> 
> ref时两层的数据是proxy 而shallow时第二层数据是 object(普通对象)
---
### readonly 和 shallowReadonly
> 将数据处理为只读 shallowReadonly仅第一层只读
```javascript
const state = reactive({a:1,b:2})
// state1的值将无法修改 修改会报错..
const state1 = readonly(state);
```
---

### toRaw 和 markRaw
> toRaw返回的对象 拷贝了一份响应式数据 使用toRaw数据修改后 不会触发更新操作
> 
> markRaw返回的对象 交给一个响应式数据 修改响应式数据中markRaw对象的值  不会触发更新操作

# Important And Extend

> 扩展内容 以及重点

## TypeScript中ref获取节点(类型)

> 类型如何有提示

vue模板写法不变 script中的类型需要使用HTMLElement

```vue
<div ref='name' />
```

```ts
/* script setup */
import { ref } from 'vue'
const name = ref<HTMLElement | null>(null)
```

---

## coustomRef自定义Ref

> 自定义ref  在执行渲染和获取指定数据做了中间层

```ts
import { customRef } from 'vue'
// 1.执行coustomRef传入一个方法 可以得到一个自定义的Ref
let data = ''
const myRef = customRef(
    /** 2.方法可以接受两个值
     * @name track
     * @description 跟踪数据 如果没有跟踪数据 get将无法获取到数据
     * @name trigger
     * @description 触发渲染数据 如果没有触发渲染 将不会更新视图
     */
	(track, trigger)=>{
    // 3.返回一个包含get和set方法的对象
    return {
      get(){
        // 4.get方法中 使用 track()跟踪数据后返回
        track()
        return data
      },
      set(value:any){
        data = value
        // 5.set方法中 使用 trigger()进行修改数据后的更新
        trigger()
      }
    }
	}
)
```



---

## teleport指定标签渲染

> 渲染传送门
>
> 瞬移组件

```html
<teleport to="#target-id"><!-- to的值是对应的渲染地点Id -->
  <div class="toast-msg">我是一个 Toast 文案</div>
</teleport>
```

---