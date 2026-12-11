# 用户模块


## 1. 业务设计

### 1.1 客户

> * 一个人全平台一个账号，手机号唯一。等级、积分跟着账号走，两家店看到的是同一个等级。
> * B 端「客户」只列在本店下过单的人。消费额、次数、首单时间、最近下单都从订单表实时算，不存冗余字段 —— 退款把单改成已取消，数字自己就跟着减回去了。
> * 「新增客户」等于开一个平台账号。同一个手机号在两家店只会有一条，不会出现两个「张三」。
> * 客户详情里能看这个人的轨迹，见 1.3。

### 1.2 访客

> * 没登录的人埋点照写，`member_id` 留空，按 `device_id` 归堆。
> * 访客列表一行一台设备，状态三种：未注册 / 已注册未下单 / 已注册已下单。
> * 已注册未下单这一档在客户列表里是找不到的（客户列表只认订单），但它是最值钱的一批人 —— 来了、看了、没买，可以照着轨迹去跟。
> * 同一个人换设备、清缓存就是一个新 `device_id`。所以这列的字面意思是「访客设备数」，不是人数。

### 1.3 客户轨迹

> * 从客户列表或访客列表点进详情，切今日 / 近 7 日 / 近 30 日。
> * 每天一行摘要（浏览几页、看了几个商品、加购几次、搜了什么、下几单），展开是逐条时间和金额。
> * 只显示本店的埋点和本店订单。店长看不到别家店的数据。
> * 匿名那段不会丢：这个人同一台设备后来登录了，登录前后的记录按 `device_id` 串起来，不用回填历史数据。


## 2. 数据流转

### 2.1 表结构

| 表 | 归属 | 作用 |
|---|---|---|
| `c_member` | 平台 | 唯一会员表，手机号全平台唯一 |
| `c_member_level` | 平台 | 等级字典，全平台一套 |
| `c_member_address` | 平台 | 收货地址，挂在账号上 |
| `log_event` | 门店 | C 端行为埋点，未登录时 `member_id` 为空 |
| `od_order` | 门店 | `member_id` 指向 `c_member.id` |

> * 门店维度不单独建表。是不是本店客户，看这家店有没有他的订单；本店花了多少，按 `shop_id` 聚合订单。
> * `c_member` 不带 `shop_id`，不在租户隔离清单里。B 端查客户必须从 `od_order` 出发 join 进来，拦截器才会自动补上本店条件。

### 2.2 身份链

```
H5 / 小程序登录
   │  JWT 里放 c_member.id
   ▼
c_member  ──── level_id ──→  c_member_level
   │
   ├── log_event.member_id        埋点（未登录为空，靠 device_id）
   ├── od_order.member_id         订单（带 shop_id，本店消费由此聚合）
   └── c_member_address.member_id 收货地址
```

> * 手机号是账号的唯一键，`openid` / `unionid` 接到微信登录后作为第二身份来源。
> * 匿名访客只有 `device_id`，没有 `c_member` 记录，也不做「登录时回填历史埋点」这种操作 —— 有并发、会写放大，查询时按 `device_id` 关联就够了。

### 2.3 表设计

```sql
CREATE TABLE IF NOT EXISTS `c_member` (
  `id`               BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `phone`            VARCHAR(20)  NOT NULL COMMENT '手机号，全平台唯一（登录账号）',
  `nickname`         VARCHAR(50)  DEFAULT NULL COMMENT '昵称',
  `avatar`           VARCHAR(255) DEFAULT NULL COMMENT '头像 URL',
  `openid`           VARCHAR(64)  DEFAULT NULL COMMENT '微信 openid（小程序登录用）',
  `unionid`          VARCHAR(64)  DEFAULT NULL COMMENT '微信 unionid（跨应用统一身份）',
  `level_id`         BIGINT       DEFAULT NULL COMMENT '会员等级（c_member_level.id）',
  `points`           INT          NOT NULL DEFAULT 0 COMMENT '积分（跨店统一）',
  `last_order_time`  DATETIME     DEFAULT NULL COMMENT '最近一次下单时间（任意门店）',
  `last_active_time` DATETIME     DEFAULT NULL COMMENT '最近活跃时间（下单或埋点上报触发）',
  `reg_shop_id`      BIGINT       DEFAULT NULL COMMENT '首次到店门店（渠道归因用）',
  `source`           TINYINT      NOT NULL DEFAULT 1 COMMENT '注册来源：1=H5 / 2=小程序 / 3=后台导入',
  `remark`           VARCHAR(255) DEFAULT NULL COMMENT '备注（B 端可见）',
  `create_time`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '注册时间',
  `update_time`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`          TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_phone` (`phone`),
  KEY `idx_openid` (`openid`),
  KEY `idx_level_id` (`level_id`),
  KEY `idx_last_order` (`last_order_time`),
  KEY `idx_create_time` (`create_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '平台会员（跨门店统一身份）';
```

> * 累计消费和下单次数刻意不建字段。它们是订单的结果，存下来就要维护，而退款、改价、删单都会让存的值变成谎话。

```sql
CREATE TABLE IF NOT EXISTS `c_member_level` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `name`        VARCHAR(50) NOT NULL COMMENT '等级名称（全平台唯一）',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值，越小等级越低',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_name` (`name`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '会员等级（平台级）';
```

```sql
CREATE TABLE IF NOT EXISTS `log_event` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `shop_id`     BIGINT       NOT NULL COMMENT '门店ID（事件发生的门店）',
  `member_id`   BIGINT       DEFAULT NULL COMMENT '会员ID（c_member.id），未登录为空',
  `device_id`   VARCHAR(64)  DEFAULT NULL COMMENT '匿名设备标识（前端生成，持久化在 storage）',
  `event_type`  VARCHAR(32)  NOT NULL COMMENT '事件类型：page_view/product_view/add_cart/search/order_submit/pay',
  `page`        VARCHAR(128) DEFAULT NULL COMMENT '页面路径',
  `target_type` VARCHAR(16)  DEFAULT NULL COMMENT '对象类型：product/sku/order',
  `target_id`   BIGINT       DEFAULT NULL COMMENT '对象ID',
  `keyword`     VARCHAR(64)  DEFAULT NULL COMMENT '搜索词',
  `ref`         VARCHAR(32)  DEFAULT NULL COMMENT '来源：h5/mini/scan/direct',
  `extra`       VARCHAR(512) DEFAULT NULL COMMENT '附加信息（JSON 字符串）',
  `create_time` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发生时间（毫秒，同秒多事件可排序）',
  PRIMARY KEY (`id`),
  KEY `idx_shop_time` (`shop_id`, `create_time`),
  KEY `idx_type_time` (`event_type`, `create_time`),
  KEY `idx_member_time` (`member_id`, `create_time`),
  KEY `idx_device_time` (`device_id`, `create_time`),
  KEY `idx_target` (`target_id`, `target_type`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = 'C端行为埋点';
```

> * 不存 IP、不存 User-Agent。这两个东西既是个人信息，也会让表大得很快，而它们能回答的问题 `device_id` 基本都能答。

### 2.4 常用聚合

```sql
-- 本店客户的消费额、单量、首末单（B 端客户列表就这一条）
SELECT member_id,
       SUM(pay_amount)  AS total_amount,
       COUNT(*)         AS total_orders,
       MIN(create_time) AS first_order_time,
       MAX(create_time) AS last_order_time
FROM od_order
WHERE shop_id = ? AND deleted = 0 AND status IN (1, 2, 3)
GROUP BY member_id;
```

> * `status IN (1,2,3)` 即待发货 / 已发货 / 已完成，待付款和已取消不计入消费。
> * 轨迹按天分组时，同一台设备的匿名段和登录段一起取：先用 `member_id` 查出该人名下所有 `device_id`，再拿这批 ID 拉全部事件。
