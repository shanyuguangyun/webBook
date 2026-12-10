# 部署

## 1. 部署原理

B 端后台、C 端 H5、两套接口、一个数据库，全部跑在一台 2 核 4G、60G 系统盘的云服务器上（OpenCloudOS 9.6）。四个容器，入口只有一个 80 端口。

```
nginx:80
  /        →  后台页面（dist/）
  /h5/     →  手机端页面（h5/）
  /api/    →  backend:8080
  /c-api/  →  c-api:8081（剥掉 /c-api 前缀）
```

两个后端都通过容器内网连 `mysql:3306`，库不对外。

| 服务 | 镜像 | 容器端口 | 对外 |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | 80 | 是，唯一入口 |
| `backend` | `eclipse-temurin:17-jre` | 8080 | 现在映射了，调试用 |
| `c-api` | `eclipse-temurin:17-jre` | 8081 | 否，只经 nginx |
| `mysql` | `mysql:8.0` | 3306 | 否，只走容器内网 |

backend 的 8080 现在映射到宿主机，方便直接打接口；不想暴露就删掉 compose 里 backend 的 `ports` 段，其余三个不用动。

三条约定决定了整套部署方式：

> * jar 不打进镜像。镜像用官方的 JRE，jar 从宿主机只读挂载进容器。换代码就是换一个文件再重建容器，不用 build 镜像、不用推仓库。
> * 前端产物也不打进镜像。`dist/` 和 `h5/` 目录直接挂到 nginx 里，传上去就生效，容器都不用重启。
> * 只有一个库，表结构只由 B 端改。`backend` 里 `flyway.enabled=true`，`c-api` 是 `false`，两边都开会在同一个 `flyway_schema_history` 上抢锁。

### 1.1 为什么都挤在 80 端口

> * 一个域名一个端口，不用买第二个域名，将来上 HTTPS 也只配一份证书。
> * H5 和后台同域，接口也同域，前端写相对路径就行（后台 `baseURL: '/api'`，H5 `BASE_URL: '/c-api/api'`），不存在跨域，也不用 nginx 加 CORS 头。
> * `/c-api/` 这个前缀是给 nginx 认路的，转给 c-api 时被 `proxy_pass http://c-api:8081/;` 结尾那个斜杠剥掉。所以 c-api 的控制器还是写 `/api/xxx`，和 B 端一致，代码里不用关心部署方式。

### 1.2 容器名

compose 里 `name: mall-prod`，服务名 `mysql / backend / c-api / nginx`，拼起来就是 `mall-prod-mysql-1` 这种。排障时看容器名就知道是哪个服务，两套后端完全对称。

## 2. 中间件

只有三个，别的一个没装。

| 组件 | 版本 | 干什么 |
|---|---|---|
| MySQL | 8.0 | 唯一的存储，两套后端共用一个库一个账号 |
| Nginx | 1.27-alpine | 静态文件 + 反向代理，全站唯一入口 |
| JRE | 17（eclipse-temurin） | 跑两个 jar 的运行时，不是中间件但算在环境里 |

### 2.1 MySQL

> * 端口不映射到宿主机，`docker compose` 里那行 `ports` 是注释掉的。要连库就 SSH 上去进容器，公网扫不到 3306。
> * 数据在 `mysql_data` 卷里，现在 207M。容器删了重建数据还在，`docker compose down -v` 才会连卷一起删，这条别手滑。
> * 字符集 `utf8mb4`，排序规则 `utf8mb4_general_ci`，时区 `Asia/Shanghai`，都在 compose 的环境变量里写死，不依赖镜像默认值。
> * 健康检查用 `mysqladmin ping`，backend 和 c-api 都配了 `depends_on: condition: service_healthy`，库没起来两个 Java 服务不会硬启。

备份就一条：

```bash
docker exec mall-prod-mysql-1 sh -c \
  'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction mall' \
  > mall-$(date +%F).sql
```

### 2.2 Nginx

> * 后台是 history 路由，`location /` 用 `try_files $uri $uri/ /index.html` 兜底，刷新任意深链接不会 404。
> * H5 是 hash 路由，只要 `index.html`。访问 `/h5` 少了斜杠会按相对路径找资源，所以单配了一条 `return 301 /h5/`。
> * 缓存按文件类型分开：

| 路径 | 缓存 | 原因 |
|---|---|---|
| `/assets/` | 30 天，immutable | 文件名带 hash，内容变了文件名就变 |
| `/h5/assets/` | 30 天，immutable | 同上 |
| `/h5/static/` | 7 天 | 图片字体，更新不频繁 |
| `/h5/`（含入口页） | `no-cache` | 入口必须每次回源，否则发版后拿不到新 hash |

> * 开了 gzip（1k 以上、级别 6），文本类资源体积能压到三成左右。
> * `/c-api/` 显式转发 `X-Shop-Id` 头，C 端的门店上下文靠它透传。
> * 两个接口都放了 `client_max_body_size 10m`，和 Spring 的 `max-file-size` 对齐，超了在 nginx 就被拦掉，不会传到后端再报错。

### 2.3 没装的

> * 没有 Redis。令牌是 JWT，服务端不存 session；暂时也没有要缓存的热点数据，加上去只是多一个要维护的进程。
> * 没有 MQ、没有 ES。订单、发货都是同步写库，量没到那一步。
> * 图片不放本地。商品图走 COS 前端直传，服务器只存 URL，磁盘压力不在这一台机器上。
> * 没有独立的监控。用 `docker stats` 和 `docker compose logs` 看，四个容器加起来占 1G 左右内存（backend 387M、mysql 430M、c-api 194M、nginx 4M），2 核 4G 还剩一半余量。

## 3. 部署步骤

### 3.1 服务器准备

只做一次：

```bash
# 装 docker（OpenCloudOS / CentOS 系）
dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
dnf install -y docker-ce docker-compose-plugin
systemctl enable --now docker
```

云控制台的**安全组**放行 22 和 80，其余不用开。系统自带的 firewalld 如果开着，同样只放 http。

开发机配 SSH 免密，`publish.sh` 靠它上传，没配每条命令都会停下来问密码：

```bash
ssh-keygen -t ed25519          # 已有就跳过
ssh-copy-id root@<IP>
```

### 3.2 首次部署

开发机构建，产物落到固定位置：

```bash
cd mall-deploy/deploy
./build.sh all
#   ../dist/        B 端前端
#   ./app.jar       B 端后端
#   ./c-api.jar     C 端接口
#   ../h5/          C 端 H5
```

打成整包传上去：

```bash
./release.sh                          # 生成 mall-deploy.tar.gz
scp mall-deploy.tar.gz root@<IP>:/root/
```

服务器解包、填密钥、起容器：

```bash
tar xzf mall-deploy.tar.gz -C /root
cd /root/mall-deploy/deploy
cp .env.example .env
vi .env                               # 至少改三个密码/密钥，见 3.4
./deploy.sh
```

`deploy.sh` 只做四件事：

> * 没有 `.env` 就从模板生成一份，两个 JWT 密钥用 `openssl rand -hex 32` 现生成。
> * 把 `.env` 权限设成 `600`。
> * 检查四份产物在不在，缺一件就退出，不会带着半套文件启动。
> * `docker compose up -d`。

### 3.3 日常发布

改完代码在开发机跑一条，构建 → 上传 → 按需重启一次做完：

```bash
cd mall-deploy/deploy
./publish.sh h5        # 改了 C 端页面/样式，最常用
./publish.sh capi      # 改了 C 端接口
./publish.sh bfront    # 改了 B 端后台前端
./publish.sh bback     # 改了 B 端后台后端
./publish.sh c         # C 端全量
./publish.sh b         # B 端全量
./publish.sh all       # 四份全量
```

| 改了什么 | 上传的东西 | 要不要重启 |
|---|---|---|
| 页面、样式 | `h5/`、`dist/` 目录 | 不用，刷新就生效 |
| Java 代码 | `app.jar`、`c-api.jar` 单文件 | 要，`--force-recreate` 对应服务 |

差别的原因就一句：目录是挂载，nginx 每次请求都读磁盘；jar 是挂载，但 JVM 只在启动时加载一次，文件换了进程里还是旧的。

脚本细节：

> * 传目录时先 `rm -rf` 远端再解包，避免旧 hash 文件越堆越多。
> * 传 jar 后只重建那一个服务，另一个不受影响，发布时另一端的用户不会断。
> * 发 `bback` 等于发数据库变更：B 端启动时 Flyway 会把没跑过的脚本按版本号跑一遍，跑失败就起不来，所以改表结构要先备份。
> * 加 `--no-build` 跳过构建，只上传你在 IDE 里已经打好的产物。
> * 默认目标 `root@119.91.239.150:/root/mall-deploy`，换机器用 `DEPLOY_HOST`、`DEPLOY_DIR` 覆盖。

### 3.4 密钥

全在 `.env`，`600` 权限，不进 git。

| 变量 | 必填 | 说明 |
|---|---|---|
| `MYSQL_PASSWORD` | 是 | 库的 root 密码，两套后端共用 |
| `JWT_SECRET` | 是 | B 端令牌签名，≥32 字节 |
| `C_JWT_SECRET` | 是 | C 端令牌签名，**必须和 B 端不同** |
| `COS_SECRET_ID / KEY` | 是 | 签发 STS 用，没有就传不了图 |
| `COS_REGION / COS_BUCKET` | 是 | 要和前端构建时的值一致 |
| `WX_APP_ID / SECRET` | 否 | 微信登录，现在是占位 |

> * 两个 JWT 密钥分开，是因为 B 端员工令牌不该能调 C 端会员接口，反之亦然。
> * 少了必填项 compose 会直接报错退出，不会带着空密钥起来。
> * COS 的 region/bucket 前端也要用，改桶的时候两边一起改，否则上传签名对不上。

## 4. 目录

服务器上就这三个目录：

```
/root/mall-deploy/
├── deploy/         编排，唯一要维护的
│   ├── docker-compose.yml
│   ├── nginx/default.conf
│   ├── .env        密钥
│   ├── app.jar     B 端后端
│   ├── c-api.jar   C 端接口
│   ├── build.sh    开发机用
│   ├── release.sh  开发机用
│   ├── publish.sh  开发机用
│   └── deploy.sh   服务器用
├── dist/           B 端前端产物
└── h5/             C 端 H5 产物
```

## 5. 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| 打开是 502 | backend 或 c-api 没起来 | `docker compose ps` 看状态，`logs -f backend` |
| 改了 Java 不生效 | jar 换了但容器没重建 | `docker compose up -d --force-recreate backend` |
| 页面是旧版 | 浏览器缓存了入口 HTML | Ctrl+F5；H5 入口是 no-cache，后台入口只能强刷 |
| H5 白屏 | 构建的 `base` 不对 | 访问 `/h5/`（带斜杠），检查 vite 的 base |
| C 端登录报错 | 库结构落后，`c_member` 不存在 | 先起 B 端让 Flyway 跑完迁移 |
| 磁盘满了 | 卷和日志涨上来 | `docker system df`，日志在 `backend_logs`、`c_api_logs` 卷里 |

常用几条：

```bash
docker compose ps
docker compose logs -f --tail=100 backend c-api
docker exec mall-prod-nginx-1 nginx -t
curl -H 'X-Shop-Id: 1' http://127.0.0.1/c-api/api/shops
```

> 现在直接用 IP 访问，没有域名也没有 HTTPS。要上的话改动只在 nginx 这一层：加 443、挂证书、80 跳转，另外三个容器不用动。
