# 部署

## 1. 部署原理

本项目用 docker compose 部署，一台机器，四个容器，一个 80 端口。

| 容器 | 镜像 | 跑什么 |
|---|---|---|
| `nginx` | `nginx:1.27-alpine` | 全站入口，静态文件 + 接口反代 |
| `mysql` | `mysql:8.0` | 数据库，数据在 `mysql_data` 卷里 |
| `backend` | `eclipse-temurin:17-jre` | 挂 `app.jar`，B 端后台接口 |
| `c-api` | `eclipse-temurin:17-jre` | 挂 `c-api.jar`，C 端接口 |

nginx 和 mysql 直接用官方仓库镜像，不自己 build。两个 jar 由 `mall-backend-master`、`mall-c-api` 用 Maven 打包；`dist` 由 `mall-front-master` 构建，`h5` 由 `mall-uni-app` 构建。四份产物放到服务器目录里，挂载进容器，`docker compose up -d` 一次起全。

80 端口按路径分：

```
/        →  dist/         后台页面
/h5/     →  h5/           手机端页面
/api/    →  backend:8080
/c-api/  →  c-api:8081
```

jar 是文件挂载，换代码要重建容器；`dist`、`h5` 是目录挂载，传上去就生效，不用重启。

## 2. 从零部署

从一台空机器开始，按顺序做。

### 2.1 装 docker（服务器）

```bash
dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
dnf install -y docker-ce docker-compose-plugin
systemctl enable --now docker
```

云控制台安全组放行 22 和 80，别的不用开。

### 2.2 构建产物（开发机）

需要 Node 18+、Maven、JDK 17。

部署目录要和四个代码仓库放在同一层，`build.sh` 靠相对路径找源码、放产物：

```
workspace/
├── mall-backend-master/
├── mall-front-master/
├── mall-c-api/
├── mall-uni-app/
└── deploy/                部署目录，脚本都在这里
```

```bash
cd deploy
./build.sh all
```

产物落到固定位置：

```
../dist/       B 端前端
./app.jar      B 端后端
./c-api.jar    C 端接口
../h5/         C 端 H5
```

### 2.3 打包上传（开发机）

```bash
./release.sh
scp ../mall-deploy.tar.gz root@119.91.239.150:/root/
```

### 2.4 解包、填密钥（服务器）

```bash
tar xzf mall-deploy.tar.gz -C /root
cd /root/mall-deploy/deploy
cp .env.example .env
openssl rand -hex 32      # 生成一个填给 JWT_SECRET，再生成一个填给 C_JWT_SECRET
vi .env
```

必改三个：

| 变量 | 填什么 |
|---|---|
| `MYSQL_PASSWORD` | 库的 root 密码，自己定一个强密码 |
| `JWT_SECRET` | `openssl rand -hex 32` 的输出 |
| `C_JWT_SECRET` | 再生成一次，不能和上面相同 |

COS 的 `COS_SECRET_ID`、`COS_SECRET_KEY` 不填也能起站，只是传不了图。

### 2.5 一键启动（服务器）

```bash
./deploy.sh
```

脚本检查四份产物、把 `.env` 设成 600，然后 `docker compose up -d`。第一次起 backend 时 Flyway 自动建表，等半分钟。

### 2.6 验证（服务器）

```bash
docker compose ps
curl -o /dev/null -w '%{http_code}\n' http://119.91.239.150/
curl -o /dev/null -w '%{http_code}\n' http://119.91.239.150/h5/
```

两个都返回 200 就成了。起不来先看 `docker compose logs -f backend c-api`。

## 3. 以后改代码

改完在开发机跑一条，构建、上传、按需重启一次做完：

```bash
cd deploy
./publish.sh h5        # C 端页面
./publish.sh capi      # C 端接口
./publish.sh bfront    # B 端前端
./publish.sh bback     # B 端后端
```

`h5`、`bfront` 传完刷新就生效；`capi`、`bback` 换了 jar，脚本会自动重建对应容器。前提是开发机配了 SSH 免密。
