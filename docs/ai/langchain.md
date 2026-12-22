# Langchain初体验

## 1. 大模型的局限

> 大模型和豆包、元宝那些产品不是一回事。那些产品在外面套了一层壳，替模型补了不少东西；而裸模型会有以下局限性。

### 1.1 没有记忆
![alt text](./langchain-01-no-memory.png)


### 1.2 知识停在训练时间
![alt text](./langchain-02-knowledge-cutoff.png)


### 1.3 不能调外部数据
![alt text](./langchain-03-no-external.png)


## 2. LangChain

> LangChain解决的是把大模型用好的工程化问题

### 2.1 四个成员

* LangChain    模型、提示词、工具、记忆的基础抽象，最核心的一层
* LangGraph    把流程做成图，管多步骤、能分支、能循环
* Deep Agent   开箱即用的智能体
* LangSmith    监控和链路追踪，出问题时能看每一步

> 对着前面三个短板看就清楚了：记忆那块有记忆模块和图里的状态；知识旧、够不着外部，靠工具和RAG把新资料接进来；流程一复杂，交给LangGraph编排；跑歪了要查，用LangSmith看链路。

### 2.2 大模型API

> DeepSeek官方的原生写法。
![alt text](./langchain-04-ds-api.png)

### 2.3 统一封装

> 同样一件事，换成LangChain的写法是这样。
![alt text](./langchain-05-chatopenai.png)

三个参数就能建出模型：base_url、api_key、model。invoke一下，拿回来的是一个AIMessage对象，正文在content里，这次用了多少token也记在usage_metadata中。可以回头对比上一张图：同样是打个招呼，原生写法要摆一遍messages结构，这里就省了。

* 原生SDK：每家一个包，写法各异
* LangChain：统一成ChatXXX，换模型主要动model和base_url

> OpenAI那套接口格式用的人越来越多，慢慢成了大家默认遵守的规矩，DeepSeek、智谱这些也都兼容它。至于ChatDeepSeek这类专用类，更多是留给各家独有的功能用的。

### 2.4 init_chat_model

> 工厂函数，给模型名，底层自动挑对应的ChatXXX类。

```python
from langchain.chat_models import init_chat_model

model = init_chat_model("deepseek-chat", model_provider="openai")
```

> .env里叫LLM_API_KEY，得手动传。

```python
import os
from dotenv import load_dotenv
from langchain.chat_models import init_chat_model

load_dotenv()
model = init_chat_model(
    "deepseek-chat",
    model_provider="openai",
    base_url=os.environ["LLM_BASE_URL"],
    api_key=os.environ["LLM_API_KEY"],
)
```

### 2.5 聚合接口

> 各家虽然都兼容了OpenAI协议，但换一家还是得改base_url、换成那家的key，分别注册充值。聚合接口就是把这些收拢到一个入口：一个base_url、一个key，背后转发到各家模型。

> 客户端仍旧是ChatOpenAI，只是base_url指向中转，model用"厂商/模型名"的格式：

```python
model = ChatOpenAI(
    model="anthropic/claude-sonnet-4",
    base_url="https://openrouter.ai/api/v1",
    api_key=os.environ["OPENROUTER_API_KEY"],
)
```

> 这样换模型才真成了只改model那一行，从Claude换到DeepSeek、Llama都是动一个字符串。

* 一个key、一份账单，不用每家都单独开户充值
* 改动少，方便横向比模型效果，或者给不同任务配不同模型
* 有的还能做故障转移，主模型不可用自动换备用的

> 跟init_chat_model不是一回事：聚合接口是在服务端把多家收成一个OpenAI兼容地址，客户端还是只用ChatOpenAI；init_chat_model是LangChain这边按模型名帮你挑ChatXXX类。

> 常见的，OpenRouter模型最全；想自己掌控就搭One API、new-api这类，把各家key挂在自己服务器上，对外也只露一个OpenAI兼容地址；国内也有不少中转平台。

> 一个要留意的：请求要先过中转这一跳，数据会经过第三方，敏感内容或合规要求高的场景得掂量下，延迟也会多一点点。

## 3. 模型的调用

> 建好之后随手换了个问题试，这段问的是"欧盟对TikTok的罚单怎么看"，跑了一次invoke。
![alt text](./langchain-06-invoke-stream.png)

> 图中stream那几行当时注释掉了，所以终端里是一次性给全的回答。

### 3.1 invoke

> 问一句，等整段答完一起给。最简单的写法是直接传字符串。

```python
res = model.invoke("用一句话解释RAG")
print(res.content)
```

> 也可以传消息列表，把角色分开，system定身份和规矩，human是用户的话。后面做多轮对话、提示词模板都是这个形态。

```python
from langchain_core.messages import SystemMessage, HumanMessage

res = model.invoke([
    SystemMessage("你是一个耐心的技术老师"),
    HumanMessage("用一句话解释RAG"),
])
```

> 返回的是AIMessage，几个常用字段：content是回答正文，usage_metadata记着这次的input_tokens、output_tokens、total_tokens，算成本就靠它；response_metadata里有模型名、耗时这些附加信息。

### 3.2 stream

> 边生成边往外吐字，网页上那种一个字一个字冒出来的效果。

```python
for chunk in model.stream("讲个冷笑话"):
    print(chunk.content, end="", flush=True)
```

> print默认打完会换行，end=""去掉换行，让每个字接着上一片连成一行；默认还会先攒在缓冲区，flush=True强制立刻刷到屏幕，不然这么小的片段会憋着一起出来，就没有逐字的效果了。

> 每次拿到的是AIMessageChunk，content只是一小片，拼起来才是完整回答。invoke要等整段生成完才有第一个字，stream第一个字很快就出来，差的就是这个首字延迟；聊天界面用它，体感上不卡。

### 3.3 batch

> 好几个问题一起扔进去，一次发出去，比挨个问省时间。返回是个列表，顺序和输入一一对应。

```python
answers = model.batch(["1+1等于几", "水的化学式"])
for a in answers:
    print(a.content)
```

> 并发数默认由框架定，想控制可以按config里设max_concurrency，避免一下子打太猛被限流。

```python
answers = model.batch(questions, config={"max_concurrency": 3})
```

### 3.4 异步

> 调模型本质就是发个HTTP请求等回复，这几秒本地CPU基本闲着。同步写法会一直钉在等回复上，这段时间就白白挂着。异步就是冲着这段等待去的。

> 核心是协程。用async def定义的函数，调用时不马上跑，而是生成一个协程任务。一堆协程任务交给同一个线程里的事件循环调度：跑到await这个要等的点，就把当前协程挂起，转头去跑别的协程；等它要的数据回来了，再切回来接着往下。所以一个线程就能同时照看很多个在等网络的请求。这些协程轮流用这一个线程，不是同时跑，是交替着往前挪。

对应的三个方法就是同步版前面加a：ainvoke、astream、abatch，参数和用法一样，只是要放在async def里、用await调用。

```python
import asyncio

async def main():
    res = await model.ainvoke("用一句话解释RAG")
    print(res.content)

    async for chunk in model.astream("讲个冷笑话"):
        print(chunk.content, end="", flush=True)

    answers = await model.abatch(["1+1等于几", "水的化学式"])

asyncio.run(main())
```

几个词拆开看：

* async def：定义协程函数，只有它里面能用await
* await：挂起当前协程去等一个异步结果，等的空档事件循环切去跑别的协程
* async for：异步版的循环，astream是一边生成一边给，所以用async for一点点接
* asyncio.run：从普通脚本启动协程入口；FastAPI里框架自己管事件循环，不用写这行

放到FastAPI里，大概长这样：

```python
from fastapi import FastAPI

app = FastAPI()

@app.post("/ask")
async def ask(q: str):
    res = await model.ainvoke(q)
    return {"answer": res.content}
```

> 顺带记一个容易混的地方：FastAPI里路由写成普通def，框架会把它丢进线程池，一个请求占一个线程，它要等就等着，不耽误别的请求，所以普通def不会堵事件循环。写成async def才是让事件循环这唯一一个线程亲自来跑，这就得靠await在等待点主动让出去；要是在async def里手滑调了同步的invoke或time.sleep，这一个线程被钉住，所有协程就一起卡在那儿了。

### 3.5 常用参数

> 建模型时除了base_url、api_key、model这些连接的必填项，还有一组控制生成行为的参数。分两类看比较清楚。

**控制生成内容**

* temperature：采样随机性，0最确定、越高越发散。抽取、分类、写代码这类要稳的调低甚至设0，写文案、头脑风暴调高。注意部分推理模型会忽略它。
* top_p：核采样，只从累计概率凑到top_p的候选词里挑。和temperature作用有重叠，一般调其中一个就行，别两个一起大改。
* max_tokens：输出长度上限，到了就截断（返回的finish_reason会是length）。想省token、控成本，或怕它啰嗦，就卡一个值。
* stop：停止词列表，生成到指定字符串就停，适合只要一段、不要后续废话的场景。

**控制请求本身**

* timeout：单次请求超时秒数。网络抖或者模型卡住时，不至于一直挂在那儿。
* max_retries：失败重试次数，应对偶发的限流（429）、网关502这类临时错误。

```python
model = ChatOpenAI(
    model=config.LLM_MODEL,
    base_url=config.LLM_BASE_URL,
    api_key=config.LLM_API_KEY,
    temperature=0.2,      # 偏稳定
    max_tokens=500,       # 最多输出500个token
    timeout=30,           # 30秒没回就超时
    max_retries=2,        # 失败最多重试2次
)
```
