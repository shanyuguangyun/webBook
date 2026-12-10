# 物流管理


## 1. 业务设计

### 1.1 发货

> * 订单列表点「发货」，弹窗里选快递公司、填单号，确认后订单从待发货变已发货。
> * 单号点「获取单号」由系统向快递100 要，也可以手工填（本地网点现结、网点直接给号的情况）。
> * 取号只把号回填到输入框，不写库。商家确认号没问题再点「确认发货」，点错了关掉弹窗就行，不会留下一张没发出去的已发货订单。

<img src="./image/express-ship.png" width="480" style="display:block;margin:0 auto">

> * 快递下拉只列本店已启用的快递，后面标着这家怎么取号。没配账号的快递照样能发，只是「获取单号」置灰，单号手工填。

### 1.2 平台侧：接一次快递100

> * 凭据全平台一份，超管在「物流服务商」里填。轨迹查询用客户编号 + 授权密钥，电子面单取号用面单 Key + 面单密钥，两组不通用，要分别去快递100 后台拿。
> * 结算方式按快递配，一家快递一行，三选一：
>   * 自有月结账号：商家跟快递公司签了协议，填月结卡号，快递费从月结账户扣。
>   * 快递100 代发：用快递100 的账号下单，从预充值里扣，商家不用跟快递签协议。
>   * 不取号：只手工填单号，本地网点现结的选这个。
> * 配一次，所有门店共用。

<img src="./image/express-account.png" width="560" style="display:block;margin:0 auto">

### 1.3 门店侧：勾选可用快递

> * 门店在「可用快递」里勾选自己要用的快递，碰不到任何密钥。
> * 「取号方式」一列显示解析结果：沿用平台账号、快递100 代发、仅手工填单号。未启用的显示「—」。
> * 加盟店单独跟快递签了约的，点「独立账号」填本店月结卡号，这一家就不走平台账号。

<img src="./image/express-shop.png" width="560" style="display:block;margin:0 auto">


## 2. 数据流转

### 2.1 表结构

> * 平台级三张，不带 `shop_id`，只有超管能改；门店级两张，带 `shop_id`，进租户隔离。

| 表 | 归属 | 作用 |
|---|---|---|
| `ex_express_config` | 平台 | 快递100 凭据，全平台一行 |
| `ex_express_company` | 平台 | 快递公司字典，编码用快递100 的 |
| `ex_express_account` | 平台 | 每家快递的结算方式与月结账号 |
| `ex_logistics_company` | 门店 | 本店勾选了哪些快递 |
| `ex_shipping_address` | 门店 | 寄件人地址 |
| `ex_freight_template` | 门店 | 运费模板 |

### 2.2 取号读了哪些表

```
od_order                   取收货人、省市区
  ├─ ex_logistics_company  本店是否启用了这家快递
  ├─ ex_express_account    平台结算方式 + 月结账号
  ├─ ex_express_config     面单 Key/Secret、模拟取号开关
  ├─ ex_shipping_address   寄件人
  └─ 快递100 printtask.do  返回运单号
```

> * 账号按四级取值：本店 `partner_id` 有值就用本店；否则看平台 `settle_mode`，`platform` 直接代发，`owner` 用平台账号，`none` 或者没有这行就返回「仅手工填单号」。
> * 取号成功只返回单号。发货接口才把 `shipping_company_id`、`shipping_code`、`shipping_no`、`shipping_time` 写进 `od_order`，状态改 2，同时写一条 `od_order_log`。

### 2.3 建表语句

> 快递100 对接配置，全平台一行

```sql
CREATE TABLE IF NOT EXISTS `ex_express_config` (
  `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `provider`        VARCHAR(32)  NOT NULL DEFAULT 'kuaidi100' COMMENT '服务商标识',
  `customer`        VARCHAR(64)  DEFAULT NULL COMMENT '客户编号（快递100后台）',
  `key_secret`      VARCHAR(255) DEFAULT NULL COMMENT '授权密钥（轨迹查询签名）',
  `label_key`       VARCHAR(64)  DEFAULT NULL COMMENT '电子面单授权Key',
  `label_secret`    VARCHAR(255) DEFAULT NULL COMMENT '电子面单密钥',
  `enabled`         TINYINT      NOT NULL DEFAULT 0 COMMENT '是否启用：1=启用 / 0=停用',
  `mock_enabled`    TINYINT      NOT NULL DEFAULT 0 COMMENT '模拟取号：1=不请求快递100 / 0=真实取号',
  `last_check_time` DATETIME     DEFAULT NULL COMMENT '上次连通性校验时间',
  `last_check_msg`  VARCHAR(255) DEFAULT NULL COMMENT '上次校验结果',
  `create_time`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`         TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_provider` (`provider`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '快递100对接配置（平台级单行）';
```

> 快递公司字典，`code` 直接作为接口的 `kuaidicom` 参数，必须是快递100 的小写拼音

```sql
CREATE TABLE IF NOT EXISTS `ex_express_company` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`        VARCHAR(32) NOT NULL COMMENT '快递100编码，如 shunfeng',
  `name`        VARCHAR(50) NOT NULL COMMENT '公司名称',
  `enabled`     TINYINT     NOT NULL DEFAULT 1 COMMENT '平台是否开放：1=可被门店勾选',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '快递公司字典（平台级）';

INSERT IGNORE INTO `ex_express_company` (`code`, `name`, `sort`) VALUES
('shunfeng','顺丰速运',1), ('zhongtong','中通快递',2), ('yuantong','圆通速递',3),
('shentong','申通快递',4), ('yunda','韵达快递',5),  ('ems','EMS',6),
('youzhengguonei','邮政快递包裹',7), ('jtexpress','极兔速递',8),
('jd','京东物流',9), ('debangwuliu','德邦快递',10), ('huitongkuaidi','百世快递',11),
('zhaijisong','宅急送',12), ('tiantian','天天快递',13), ('youshuwuliu','优速快递',14);
```

> 结算方式与月结账号，一家快递一行，没有行等价于不取号

```sql
CREATE TABLE IF NOT EXISTS `ex_express_account` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `company_id`  BIGINT      NOT NULL COMMENT '快递公司字典ID',
  `settle_mode` VARCHAR(16) NOT NULL DEFAULT 'none' COMMENT '结算方式：owner / platform / none',
  `partner_id`  VARCHAR(64) DEFAULT NULL COMMENT '月结账号（owner 时必填）',
  `partner_key` VARCHAR(128) DEFAULT NULL COMMENT '月结账号密钥',
  `net`         VARCHAR(64) DEFAULT NULL COMMENT '网点编码（部分快递需要）',
  `temp_id`     VARCHAR(64) DEFAULT NULL COMMENT '面单模板ID',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记（本表不使用）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_company` (`company_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '结算方式与月结账号（平台级）';
```

> 门店可用快递，勾选即一行，取消勾选置 `enabled=0` 不删记录

```sql
CREATE TABLE IF NOT EXISTS `ex_logistics_company` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID',
  `company_id`  BIGINT       DEFAULT NULL COMMENT '字典ID',
  `name`        VARCHAR(50)  NOT NULL COMMENT '名称快照',
  `code`        VARCHAR(30)  DEFAULT NULL COMMENT '编码快照',
  `partner_id`  VARCHAR(64)  DEFAULT NULL COMMENT '本店独立月结账号（可空）',
  `partner_key` VARCHAR(128) DEFAULT NULL COMMENT '本店月结密钥',
  `net`         VARCHAR(64)  DEFAULT NULL COMMENT '网点编码',
  `temp_id`     VARCHAR(64)  DEFAULT NULL COMMENT '面单模板ID',
  `remark`      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `enabled`     TINYINT      NOT NULL DEFAULT 1 COMMENT '本店是否启用',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序值',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_shop_company` (`shop_id`, `company_id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '门店可用快递';
```

> 寄件人地址，取号时取第一条

```sql
CREATE TABLE IF NOT EXISTS `ex_shipping_address` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID',
  `sender`      VARCHAR(50)  NOT NULL COMMENT '发货人',
  `phone`       VARCHAR(20)  NOT NULL COMMENT '联系方式',
  `province`    VARCHAR(50)  DEFAULT NULL COMMENT '省份',
  `city`        VARCHAR(50)  DEFAULT NULL COMMENT '城市',
  `district`    VARCHAR(50)  DEFAULT NULL COMMENT '区县',
  `detail`      VARCHAR(255) DEFAULT NULL COMMENT '详细地址',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '发货地址';
```

> 运费模板，目前只有配置，下单运费写 0

```sql
CREATE TABLE IF NOT EXISTS `ex_freight_template` (
  `id`            BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`       BIGINT      NOT NULL COMMENT '所属门店ID',
  `name`          VARCHAR(50) NOT NULL COMMENT '模板名称',
  `pricing_type`  TINYINT     NOT NULL DEFAULT 1 COMMENT '计价方式：1=按件数 / 2=按重量',
  `is_default`    TINYINT     NOT NULL DEFAULT 0 COMMENT '是否默认模板',
  `delivery_time` INT         NOT NULL DEFAULT 24 COMMENT '承诺发货时长（小时）',
  `free_shipping` TINYINT     NOT NULL DEFAULT 0 COMMENT '是否包邮',
  `create_time`   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '运费模板';
```
