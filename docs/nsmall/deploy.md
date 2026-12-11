# 部署

命令里的 `SERVER_IP` 换成服务器地址。

## 1. 部署方式

docker compose，一台机器，四个容器，一个 80 端口。nginx 和 mysql 用官方镜像，两个 jar 和两份前端产物在本地构建好，传到服务器挂载进容器。

| 容器 | 镜像 | 跑什么 | 对外 |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | 静态文件 + 接口反代 | 80 |
| `mysql` | `mysql:8.0` | 数据库，数据在 `mysql_data` 卷 | 不对外 |
| `backend` | `eclipse-temurin:17-jre` | `app.jar`，B 端接口 | 8080 |
| `c-api` | `eclipse-temurin:17-jre` | `c-api.jar`，C 端接口 | 不对外 |

80 端口按路径分：

```
/        →  dist/         后台页面
/h5/     →  h5/           手机端页面
/api/    →  backend:8080
/c-api/  →  c-api:8081
```

jar 是文件挂载，换代码要重建容器；`dist`、`h5` 是目录挂载，传上去就生效，不用重启。

## 2. 目录

本地开发机，部署目录必须和四个仓库同级，`build.sh` 靠相对路径找源码：

```
workspace/
├── mall-backend-master/      B 端后端
├── mall-front-master/        B 端前端
├── mall-c-api/               C 端接口
├── mall-uni-app/             C 端 H5
├── dist/                     B 端前端产物
├── h5/                       C 端 H5 产物
└── deploy/
    ├── docker-compose.yml
    ├── nginx/default.conf
    ├── .env                  密钥，不进版本库
    ├── app.jar
    ├── c-api.jar
    ├── build.sh              本地构建
    ├── publish.sh            一键发布
    └── deploy.sh             服务器启动
```

服务器上结构一样，只是不带构建脚本：

```
/root/mall-deploy/
├── deploy/   编排、配置、两个 jar
├── dist/
└── h5/
```

## 3. 配置文件

### 3.1 docker-compose.yml

```yaml
name: mall-prod

services:
  mysql:
    image: mysql:8.0
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_PASSWORD:?请在 .env 中配置 MYSQL_PASSWORD}
      MYSQL_DATABASE: ${MYSQL_DATABASE:-mall}
      MYSQL_CHARACTER_SET_SERVER: utf8mb4
      MYSQL_COLLATION_SERVER: utf8mb4_general_ci
      TZ: Asia/Shanghai
    volumes:
      - mysql_data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-uroot", "-p${MYSQL_PASSWORD}"]
      interval: 10s
      timeout: 5s
      retries: 10

  backend:
    image: eclipse-temurin:17-jre
    restart: unless-stopped
    command: ["java", "-jar", "/app/app.jar"]
    depends_on:
      mysql:
        condition: service_healthy
    volumes:
      - ./app.jar:/app/app.jar:ro
      - backend_logs:/logs
      - backend_uploads:/app/uploads
    environment:
      SPRING_PROFILES_ACTIVE: prod
      MYSQL_HOST: mysql
      MYSQL_PORT: "3306"
      MYSQL_DATABASE: ${MYSQL_DATABASE:-mall}
      MYSQL_USERNAME: ${MYSQL_USERNAME:-root}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
      JWT_SECRET: ${JWT_SECRET:?请在 .env 中配置 JWT_SECRET}
      JWT_ACCESS_TTL: ${JWT_ACCESS_TTL:-1800000}
      JWT_REFRESH_TTL: ${JWT_REFRESH_TTL:-604800000}
      COS_REGION: ${COS_REGION:-ap-guangzhou}
      COS_BUCKET: ${COS_BUCKET:-}
      COS_SECRET_ID: ${COS_SECRET_ID:-}
      COS_SECRET_KEY: ${COS_SECRET_KEY:-}
      LOG_HOME: /logs
      UPLOAD_DIR: /app/uploads
    healthcheck:
      test: ["CMD-SHELL", "bash -c 'exec 3<>/dev/tcp/127.0.0.1/8080'"]
      interval: 15s
      timeout: 5s
      retries: 10
      start_period: 40s
    ports:
      - "8080:8080"

  c-api:
    image: eclipse-temurin:17-jre
    restart: unless-stopped
    command: ["java", "-jar", "/app/c-api.jar"]
    depends_on:
      mysql:
        condition: service_healthy
    volumes:
      - ./c-api.jar:/app/c-api.jar:ro
      - c_api_logs:/logs
    environment:
      SPRING_PROFILES_ACTIVE: prod
      MYSQL_HOST: mysql
      MYSQL_PORT: "3306"
      MYSQL_DATABASE: ${MYSQL_DATABASE:-mall}
      MYSQL_USERNAME: ${MYSQL_USERNAME:-root}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
      C_JWT_SECRET: ${C_JWT_SECRET:?请在 .env 中配置 C_JWT_SECRET}
      C_JWT_TTL: ${C_JWT_TTL:-604800000}
      WX_APP_ID: ${WX_APP_ID:-}
      WX_APP_SECRET: ${WX_APP_SECRET:-}
      LOG_HOME: /logs
    healthcheck:
      test: ["CMD-SHELL", "bash -c 'exec 3<>/dev/tcp/127.0.0.1/8081'"]
      interval: 15s
      timeout: 5s
      retries: 10
      start_period: 40s

  nginx:
    image: nginx:1.27-alpine
    restart: unless-stopped
    depends_on:
      - backend
      - c-api
    ports:
      - "80:80"
    volumes:
      - ../dist:/usr/share/nginx/html:ro
      - ../h5:/usr/share/nginx/h5:ro
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf:ro

volumes:
  mysql_data:
  backend_logs:
  backend_uploads:
  c_api_logs:
```

两个后端都配了 `depends_on: service_healthy`，mysql 没起来它们不会启动。`restart: unless-stopped` 保证机器重启后容器自己起来。

### 3.2 nginx/default.conf

```nginx
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    gzip on;
    gzip_min_length 1k;
    gzip_comp_level 6;
    gzip_vary on;
    gzip_types text/plain text/css text/javascript application/json
               application/javascript application/xml image/svg+xml;

    # 后台静态资源，文件名带 hash，长缓存
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # 后台 SPA，history 路由回退到 index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # 少了斜杠会按相对路径找资源
    location = /h5 {
        return 301 /h5/;
    }

    location /h5/assets/ {
        alias /usr/share/nginx/h5/assets/;
        expires 30d;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location /h5/static/ {
        alias /usr/share/nginx/h5/static/;
        expires 7d;
        add_header Cache-Control "public";
        access_log off;
    }

    # H5 入口不缓存，发版后刷新即生效
    location /h5/ {
        alias /usr/share/nginx/h5/;
        index index.html;
        add_header Cache-Control "no-cache";
        try_files $uri $uri/ /h5/index.html;
    }

    # B 端接口，原样转发（后端控制器自带 /api 前缀）
    location /api/ {
        proxy_pass http://backend:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 60s;
        proxy_read_timeout 60s;
        client_max_body_size 10m;
    }

    # C 端接口，结尾斜杠把 /c-api 剥掉
    location /c-api/ {
        proxy_pass http://c-api:8081/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Shop-Id $http_x_shop_id;
        proxy_connect_timeout 60s;
        proxy_read_timeout 60s;
        client_max_body_size 10m;
    }
}
```

`proxy_pass http://c-api:8081/` 结尾那个斜杠是关键：带斜杠会剥掉 `/c-api` 前缀，所以 C 端控制器还是写 `/api/xxx`。

### 3.3 .env

模板 `.env.example`：

```bash
MYSQL_PASSWORD=CHANGE_ME_DB_PASSWORD
MYSQL_DATABASE=mall
MYSQL_USERNAME=root

JWT_SECRET=CHANGE_ME_OPENSSL_RAND_HEX_32
C_JWT_SECRET=CHANGE_ME_OPENSSL_RAND_HEX_32

COS_REGION=ap-guangzhou
COS_BUCKET=
COS_SECRET_ID=
COS_SECRET_KEY=
```

必须手动改的只有一项：

| 变量 | 说明 |
|---|---|
| `MYSQL_PASSWORD` | 库的 root 密码，首次启动前必须填 |

`JWT_SECRET`、`C_JWT_SECRET` 由 `deploy.sh` 用 `openssl rand -hex 32` 自动生成，两个值不同。COS 三项不填也能起站，只是传不了图。

`.env` 权限 600，不进版本库。

### 3.4 deploy.sh

服务器上唯一要跑的脚本：

```bash
#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

command -v docker >/dev/null 2>&1 || { echo "❌ 未找到 docker" >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "❌ docker compose 不可用" >&2; exit 1; }

# ---------- 1. 环境变量 ----------
if [ ! -f .env ]; then
  echo "==> 首次部署：从 .env.example 生成 .env"
  cp .env.example .env
  if command -v openssl >/dev/null 2>&1; then
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env
    sed -i "s|^C_JWT_SECRET=.*|C_JWT_SECRET=$(openssl rand -hex 32)|" .env
  else
    echo "    ⚠️  请手动填写 .env 中的 JWT_SECRET / C_JWT_SECRET（各 >= 32 字节）"
  fi
  chmod 600 .env
  echo ""
  echo "✅ 已生成 .env，两个 JWT 密钥自动填好了"
  echo "   请先改 MYSQL_PASSWORD（COS 密钥可选），改完再执行一次 ./deploy.sh"
  exit 0
fi

# ---------- 2. 产物校验 ----------
if [ "${1:-}" != "--no-check" ]; then
  MISSING=0
  for f in app.jar c-api.jar ../dist/index.html ../h5/index.html; do
    if [ ! -e "$f" ]; then
      echo "❌ 缺少产物：$f" >&2
      MISSING=1
    fi
  done
  [ "$MISSING" = "0" ] || {
    echo "   请先在开发机执行 ./build.sh，再把 deploy/、dist/、h5/ 一并上传。" >&2
    exit 1
  }
  echo "==> 产物校验通过"
fi

# ---------- 3. 拉起 ----------
echo "==> docker compose up -d"
docker compose up -d

echo ""
echo "✅ 部署完成"
echo ""
echo "   入口（同一个 80 端口，按路径分）："
echo "     B 端后台   http://<IP>/"
echo "     C 端 H5    http://<IP>/h5/"
echo "     B 端接口   http://<IP>/api/"
echo "     C 端接口   http://<IP>/c-api/api/"
echo ""
echo "   常用命令："
echo "     docker compose ps"
echo "     docker compose logs -f backend c-api"
echo "     docker compose down"
```

## 4. 从零部署

### 4.1 装 docker

```bash
dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
dnf install -y docker-ce docker-compose-plugin
systemctl enable --now docker
```

安全组放行 22 和 80。

### 4.2 本地构建

需要 Node 18+、Maven 3.9+、JDK 17。

```bash
cd deploy
./build.sh all
```

四份产物落到固定位置：

| 产物 | 来源 | 实际命令 |
|---|---|---|
| `dist/` | `mall-front-master` | `npm run build` |
| `app.jar` | `mall-backend-master` | `mvn clean package -DskipTests` |
| `c-api.jar` | `mall-c-api` | `mvn clean package -DskipTests` |
| `h5/` | `mall-uni-app` | `npm run build:h5` |

### 4.3 传到服务器

首次整包传，不需要中间文件：

```bash
cd ..                       # 回到 workspace
tar czf - deploy dist h5 | ssh root@SERVER_IP 'mkdir -p /root/mall-deploy && tar xzf - -C /root/mall-deploy'
```

以后只传变动的部分：

```bash
rsync -az --delete h5/   root@SERVER_IP:/root/mall-deploy/h5/
rsync -az --delete dist/ root@SERVER_IP:/root/mall-deploy/dist/
scp deploy/app.jar deploy/c-api.jar root@SERVER_IP:/root/mall-deploy/deploy/
```

### 4.4 启动

```bash
ssh root@SERVER_IP
cd /root/mall-deploy/deploy
./deploy.sh          # 第一次：生成 .env 后退出
vi .env              # 改 MYSQL_PASSWORD
./deploy.sh          # 第二次：真正启动
```

第一次起 backend 会跑 Flyway 建表，等半分钟。

### 4.5 验证

```bash
docker compose ps
curl -o /dev/null -w '%{http_code}\n' http://SERVER_IP/
curl -o /dev/null -w '%{http_code}\n' http://SERVER_IP/h5/
curl -o /dev/null -w '%{http_code}\n' http://SERVER_IP/api/admin/shops
curl -o /dev/null -w '%{http_code}\n' -H 'X-Shop-Id: 1' http://SERVER_IP/c-api/api/shops
```

前两个 200 是页面通了；第三个 401 说明请求到了后端（没登录），第四个 200 说明 C 端接口通了。哪个 502 就是对应的容器没起来。

## 5. 日常发布

个人项目不用每次打包上传，本地一条命令完成构建、上传、重启。前提是开发机配了 SSH 免密：

```bash
ssh-copy-id root@SERVER_IP
```

`publish.sh` 核心：

```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

HOST="${DEPLOY_HOST:-root@SERVER_IP}"
REMOTE="${DEPLOY_DIR:-/root/mall-deploy}"
SSH_OPTS="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR"

# 静态产物：目录挂载，传完即生效，不重启
push_dir() {
  ssh $SSH_OPTS "$HOST" "mkdir -p '$2' && rm -rf '$2'/*"
  tar czf - -C "$1" . | ssh $SSH_OPTS "$HOST" "tar xzf - -C '$2'"
}

# jar：文件挂载，必须重建容器
push_jar() {
  scp $SSH_OPTS -q "$1" "$HOST:$2"
  ssh $SSH_OPTS "$HOST" "cd '$REMOTE/deploy' && docker compose up -d --force-recreate '$3'"
}

case "${1:-}" in
  h5)     ./build.sh h5     && push_dir ../h5   "$REMOTE/h5" ;;
  bfront) ./build.sh bfront && push_dir ../dist "$REMOTE/dist" ;;
  capi)   ./build.sh capi   && push_jar c-api.jar "$REMOTE/deploy/c-api.jar" c-api ;;
  bback)  ./build.sh bback  && push_jar app.jar   "$REMOTE/deploy/app.jar"   backend ;;
  *)      echo "用法：./publish.sh [h5|bfront|capi|bback]" ;;
esac
```

用法：

```bash
cd deploy
./publish.sh h5        # 改了 C 端页面
./publish.sh bfront    # 改了 B 端前端
./publish.sh capi      # 改了 C 端接口
./publish.sh bback     # 改了 B 端后端
```

| 改了什么 | 上传什么 | 要重启吗 |
|---|---|---|
| 页面、样式 | 目录 | 不用，刷新生效 |
| Java 代码 | jar | 要，脚本自动重建对应容器 |

完整版还支持 `c`、`b`、`all` 组合发布，以及 `--no-build` 跳过构建。

## 6. 排障

```bash
docker compose ps                        # 容器状态
docker compose logs -f --tail=100 backend c-api
docker exec mall-prod-nginx-1 nginx -t   # 配置语法
```

| 现象 | 原因 | 处理 |
|---|---|---|
| 502，容器全是 healthy | nginx 缓存了旧容器 IP | `docker compose restart nginx` |
| 502，backend 没起来 | 库连不上或迁移失败 | 看 `logs backend` |
| 改了 Java 不生效 | 容器没重建 | `docker compose up -d --force-recreate backend` |
| 页面是旧版 | 浏览器缓存 | Ctrl+F5 |
| 登录报错、表不存在 | 迁移没跑 | 先起 backend，等 Flyway 跑完 |

> * nginx 只在启动时解析一次 `backend` / `c-api` 这两个域名，之后一直用缓存的内网 IP。换 jar 会重建容器、换掉 IP，nginx 还拿着旧的，就是 502。所以**每次换 jar 之后都要重启一次 nginx**，`publish.sh` 里已经带上了。
> * 改前端不用重启 —— `dist` 和 `h5` 是目录挂载，传上去就生效。
