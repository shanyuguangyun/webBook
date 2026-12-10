# 物流管理


## 1. 发货其实是三个动作

第一版我把发货做成了一个动作：点一下，填个单号，状态变「已发货」。真正按商家习惯走过一遍才发现，这里其实是三件事，而且顺序不能调：

| 动作 | 做什么 | 谁给结果 |
|---|---|---|
| 打单（取号） | 告诉快递公司「这单我要发，寄到哪」 | 快递公司回一个运单号 + 一张面单 |
| 打印面单 | 把面单打出来贴包裹上 | 打印机 |
| 发货 | 包裹交给快递员揽收 | 商家点确认 |

运单号必须先有，面单才打得出来；面单没贴、包裹没交出去，系统里记「已发货」就是假的。

所以代码里拆成两个接口：

```
POST  /api/admin/orders/{id}/label   取号。只返回单号，不动订单
PATCH /api/admin/orders/{id}/ship    发货。把单号写进订单，状态 1 → 2
```

取号之后商家能在弹窗里看见号，觉得不对可以换一家快递重新取，或者干脆关掉。**取号不落库**，就是为了留这个反悔的机会。如果取号即发货，点错一次就得走退款取消，很别扭。

按钮文案叫「获取单号」而不是「打单」，是因为现在只拿到了号，没拿面单文件。等把面单预览补上，再改成「打单」才算名副其实。


## 2. 单号为什么不能让商家自己填

运单号不是随机数。它由快递公司的系统按「哪家快递 + 哪个网点 + 哪个结算账号」分配，号码段还跟快递绑定（顺丰 `SF`、中通 `75`、圆通 `YT`）。

商家手抄有两个后果：抄错一位，这票货的轨迹一辈子查不到；月底跟快递公司对月结单，也对不上账。

所以整条链路只有一条硬规矩：**单号由服务端向快递公司要**。商家可以在输入框里改（比如网点现场给的号），但系统不会替他编。


## 3. 两套凭据，别当成一套

这是接快递100 时踩的第一个坑。快递100 不是「一个大接口」，是好几条产品线，各自签约、各自一套凭据：

| 用途 | 接口 | 凭据 |
|---|---|---|
| 查物流轨迹 | `poll/query.do` | `customer` + `keySecret` |
| 电子面单取号 | `printapi/printtask.do` | `labelKey` + `labelSecret` |

两套不通用。我一开始以为配一组 `customer/keySecret` 就能连取号一起用，结果取号一直失败，报错还很含糊。后来去快递100 后台才发现「电子面单」要单独开通，key 和 secret 在另一个页面。

现在 `ex_express_config` 里两组凭据分开存，`label_key/label_secret` 允许为空。空着就只影响取号，不影响别的。


## 4. 表怎么分

物流一共 6 张表。分的依据只有一条：**这份数据属于平台，还是属于门店**。

- 平台级（不带 `shop_id`，超管维护）：`ex_express_config`、`ex_express_company`、`ex_express_account`
- 门店级（带 `shop_id`，进租户隔离）：`ex_logistics_company`、`ex_shipping_address`
- 运费模板 `ex_freight_template` 也是门店级，跟取号无关，放在最后说

### 4.1 对接配置（平台级单行）

```sql
CREATE TABLE IF NOT EXISTS `ex_express_config` (
  `id`              BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `provider`        VARCHAR(32)  NOT NULL DEFAULT 'kuaidi100' COMMENT '服务商标识（预留多服务商）',
  `customer`        VARCHAR(64)  DEFAULT NULL COMMENT '客户编号（快递100后台「我的信息」）',
  `key_secret`      VARCHAR(255) DEFAULT NULL COMMENT '授权密钥（轨迹查询签名用）',
  `label_key`       VARCHAR(64)  DEFAULT NULL COMMENT '电子面单授权Key（云打印）',
  `label_secret`    VARCHAR(255) DEFAULT NULL COMMENT '电子面单密钥（面单签名用）',
  `enabled`         TINYINT      NOT NULL DEFAULT 0 COMMENT '是否启用：1=启用 / 0=停用',
  `mock_enabled`    TINYINT      NOT NULL DEFAULT 0 COMMENT '模拟取号：1=不请求快递100 / 0=真实取号',
  `last_check_time` DATETIME     DEFAULT NULL COMMENT '上次连通性校验时间',
  `last_check_msg`  VARCHAR(255) DEFAULT NULL COMMENT '上次校验结果说明',
  `create_time`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`         TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_provider` (`provider`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '快递100对接配置（平台级单行）';
```

`uk_provider` 这个唯一键不是为了防重复插入，是为了让「只有一行」变成数据库约束。否则哪次并发保存多插一行，读的时候 selectOne 直接抛异常。

密钥的规矩：查询接口只回 `****1a2b` 这种脱敏值，编辑时留空表示不修改。明文只在服务端内存里出现一次，用于签名。

### 4.2 快递公司字典（平台级）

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
```

`code` 直接作为接口的 `kuaidicom` 参数，所以必须是快递100 的小写拼音，一个字都不能差：

```sql
INSERT INTO `ex_express_company` (`code`, `name`, `sort`) VALUES
('shunfeng','顺丰速运',1), ('zhongtong','中通快递',2), ('yuantong','圆通速递',3),
('shentong','申通快递',4), ('yunda','韵达快递',5),  ('ems','EMS',6),
('youzhengguonei','邮政快递包裹',7), ('jtexpress','极兔速递',8),
('jd','京东物流',9), ('debangwuliu','德邦快递',10), ('huitongkuaidi','百世快递',11),
('zhaijisong','宅急送',12), ('tiantian','天天快递',13), ('youshuwuliu','优速快递',14);
```

这里我改过两次。最初字典用的是快递鸟的编码体系（`SF`/`ZTO` 大写），跟快递100 完全不兼容，接口调一次错一次。改过来之后又漏了 `ems`：老数据的 `EMS` 和字典的 `ems` 在 `utf8mb4_general_ci` 下比不出来，回填脚本静默跳过了它，最后用 `BINARY` 比较才修掉。

教训是编码这类外部契约不要自己造，也不要用大小写不敏感的列去存它。存储层不该承担「这两个值是不是同一个东西」的判断。

### 4.3 结算方式与账号（平台级）

```sql
CREATE TABLE IF NOT EXISTS `ex_express_account` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `company_id`  BIGINT      NOT NULL COMMENT '快递公司字典ID（ex_express_company.id）',
  `settle_mode` VARCHAR(16) NOT NULL DEFAULT 'none' COMMENT '结算方式：owner / platform / none',
  `partner_id`  VARCHAR(64) DEFAULT NULL COMMENT '月结账号（owner 时必填）',
  `partner_key` VARCHAR(128) DEFAULT NULL COMMENT '月结账号密钥',
  `net`         VARCHAR(64) DEFAULT NULL COMMENT '网点编码（部分快递需要）',
  `temp_id`     VARCHAR(64) DEFAULT NULL COMMENT '面单模板ID（快递100后台生成）',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记（本表不使用）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_company` (`company_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '结算方式与月结账号（平台级）';
```

两个刻意的决定：

**不预插 14 行。** 行不存在就等价于 `none`，省掉一堆没意义的数据。商家第一次给顺丰选结算方式时才建这一行。

**不做逻辑删除。** 取消了就是把 `settle_mode` 改成 `none`，不删行。因为 `uk_company` 是唯一键，「删了再加」会撞上逻辑删除留下的旧行。语义上也更准确：取消配置是「不再取号」，不是「这行不存在」。

### 4.4 门店可用快递（门店级）

```sql
CREATE TABLE IF NOT EXISTS `ex_logistics_company` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID',
  `company_id`  BIGINT       DEFAULT NULL COMMENT '字典ID（ex_express_company.id）',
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

这张表以前是「商家自己维护快递公司」（自己填名字、自己填编码），现在只是**勾选关系**：勾上就是一行，取消勾选把 `enabled` 置 0 而不删记录，本店配过的账号不会因为手抖点错而丢。

`name`/`code` 保留成快照，理由和订单里存商品名一样：字典改名了，历史单据不该跟着变样。

### 4.5 寄件人地址（门店级）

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

取号时必须传寄件人，没有就报错让人去补：「请先在『发货地址』里维护寄件人信息」。目前取第一条，多地址以后再说。

### 4.6 运费模板（门店级）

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

这张表现在只有增删改查，下单时运费直接写 0，模板还没参与计价。它的字段（按件/按重、包邮、承诺发货时长）已经够用，缺的是「地区组合 + 首件/续件价格」那张明细表。等真要做的时候再加，不提前设计。


## 5. 结算方式：这块我改了四轮

这是物流模块里唯一需要业务判断的地方，前后推翻四次。过程比结论有用，所以留在文档里。

### 5.1 第一版：门店各自配凭据

V12 的做法是 `ex_express_platform` 带 `shop_id`，每个门店存一份快递100 的 service_id / api_key / secret，前端还能看到明文。

问题很明显：小店老板不会为了发几个包裹去注册快递100，注册了也不知道往哪填；密钥明文回显，等于把账号交给所有店员。同一个主体开三家店，还要配三遍一样的东西。

### 5.2 第二版：账号挂在门店×快递

V16 把凭据收到平台级一行，方向对了。但顺手把月结账号挂在了 `ex_logistics_company` 上，等于 **N 家门店 × M 家快递，配 N×M 次**。

这是没想清楚「月结账号到底属于谁」。月结是商家法人和快递公司签的协议，跟门店数量没有关系。

### 5.3 第三版：补面单凭据

V19 又发现：能查轨迹不代表能取号，取号要另一套 key/secret。加上 `label_key/label_secret`，同时加了 `mock_enabled`——手上没有真实月结账号，不开这个开关整条链路没法联调。

### 5.4 第四版：下沉到平台，显式三态

V22 新建 `ex_express_account`，一家快递一行，用一个字段把话说清楚：

| `settle_mode` | 钱付给谁 | 要填什么 | 适合 |
|---|---|---|---|
| `owner` | 商家，走月结账户 | 月结账号 + 密钥 + 网点/模板 | 已经跟快递签了协议的连锁 |
| `platform` | 快递100，从预充值里扣 | 什么都不用填 | 单量小、不想挨个签协议 |
| `none` | 没人付，不取号 | 无 | 本地网点现结，单号现场给 |

为什么不用「`partner_id` 是否为空」去推断？因为代码里区分不出两种空：**「忘了填」和「本来就不需要填」**。前者要报错提醒，后者是正常状态。用一个显式字段，判断就变成一次字符串比较。

### 5.5 解析时按四级往下走

账号有两个来源：平台默认、门店覆盖。合并逻辑在 `ExpressAccountService.resolve()`：

```
本店这行 partner_id 有值？
  ├─ 有 → owner，用本店账号              （加盟店：各签各的）
  └─ 没有 → 看平台这行的 settle_mode
              ├─ platform → 代发，不传 partnerId
              ├─ owner    → 用平台账号；平台也没填账号就降级为 none
              └─ none / 没这行 → none，只能手工填单号
```

门店覆盖这一级是给加盟场景留的。直营连锁大概率永远用不到，但删掉它，加盟商就只能自己再注册一个快递100，反而更麻烦。留着不占什么成本，界面上也只是「账号信息」那一列多一种来源标注。

四种状态在前端是这么显示的：

| 场景 | 门店侧显示 |
|---|---|
| 本店填了账号 | 本店独立账号 |
| 平台 `owner` 且填了账号 | 沿用平台账号 |
| 平台 `platform` | 快递100 代发 |
| 平台 `none` / 没配 | 仅手工填单号 |

**没配账号的快递照样能发货**，只是单号要手工填。把「能不能取号」和「能不能用这家快递」绑在一起，会直接限制商家：门店用极兔可能只是本地网点现结，压根没月结。


## 6. 取一次号，具体发生了什么

### 6.1 前端

订单列表点「发货」，弹窗里三样东西：快递下拉（只列本店勾选且启用的）、单号输入框、「获取单号」按钮。

选快递时按钮会根据 `canLabel` 决定是否可点，不可点时下面有一行灰字说明原因。点下去拿到号，只回填到输入框，弹一句「已取到运单号」。商家看完再点「确认发货」。

如果是模拟号，额外标一行「模拟单号，查询不到轨迹」，避免演示时被当成真号。

### 6.2 后端校验链

`ExpressLabelService.label()` 按顺序卡六道，任何一道不过就直接返回中文原因，不抛 500：

1. 订单存在（租户拦截器保证只能取本店订单）
2. 订单状态 < 2，已发货的不重复取号
3. 有 `shippingCompanyId`，没有就提示「请先选择物流公司」
4. 这家快递在本店已启用
5. `mock_enabled` 打开 → 走模拟；否则平台必须已启用、面单 Key/Secret 已配齐
6. 结算方式能解析出可用账号（`canLabel`），否则提示「未配置取号账号，请手工填写单号」

### 6.3 报文

`printtask.do`，`method=order`，`type=10`（电子面单）。签名：

```
sign = MD5(param + t + labelKey + labelSecret)   // 结果转大写
```

两个分支的差别只在一个地方：`owner` 要带月结账号四件套，`platform` **故意不传** `partnerId`。

```json
// owner
{ "kuaidicom": "shunfeng", "partnerId": "7551234567", "partnerKey": "...",
  "net": "...", "tempId": "...", "recMan": {...}, "sendMan": {...},
  "cargo": "...", "count": 1, "payType": "SHIPPER", "expType": "标准快递" }

// platform：同样结构，但没有 partnerId / partnerKey / net / tempId
```

不传 `partnerId` 就是「让快递100 用它的账号下单」。这是快递100 明确定义的行为，前提是后台开通了「电子面单平台运力」。没开通会返回明确错误，我们把 `message` 原样透传给商家，不做二次包装——「月结账号未开通电子面单」这种话，比「取号失败」有用一百倍。

### 6.4 失败怎么说话

快递100 的失败方式有点坑：**凭据无效时返回 HTTP 200，body 是空的**。直接当 JSON 解析会得到空节点，最后只能报「未返回运单号」，排查方向完全错。

所以单独判空：

```java
if (!StringUtils.hasText(raw)) {
    throw new BizException(PARAM_ERROR,
        "快递100 未返回内容，请检查面单 Key/Secret 是否正确、电子面单是否已开通");
}
```

业务失败（有 code、有 message，只是没给单号）则透传原文。

### 6.5 省市区为什么单独存三列

面单要求省、市、区、详细地址分四个字段传，订单表原来只存了一整串 `receiver_address`。

V19 给 `od_order` 加了 `receiver_province/city/district` 三列，C 端下单时从地址簿带过来。历史订单没有这三列，取号时用正则从文本里剥：先认省（`省|自治区|特别行政区`），再认市，再认区县，直辖市单独处理（省市同值）。

剥不出来就报错：「收货地址缺少省/市/区，无法取号」，让商家找买家补全。**不猜**。省市区错一个字快递公司就拒单，与其返回一个 400，不如把话说清楚。


## 7. 没有月结账号时怎么开发：模拟取号

真实取号要月结账号，签协议、开电子面单、等审核，一周起步。为了不被这个卡住，加了 `mock_enabled`。

打开后不请求快递100，本地按快递编码造一个格式合法的号：

```
前缀（顺丰 SF / 中通 75 / 圆通 YT）+ 日期 yyyyMMdd + 6 位随机
例：SF20261210042813
```

前缀刻意跟真实号段一致，截图和演示不像假的；同时 `mock=true` 一路传到前端，界面上明确标注。

它跑的是同一条链路：选快递 → 校验结算方式 → 回填 → 发货 → 写库 → C 端订单详情能看到单号。唯一不同的是没出网。

**上线前要关。** 关掉之后如果没配真实凭据，取号会直接报错并提示去配 Key/Secret，不会静默降级。


## 8. 界面上是什么样

**平台侧「物流服务商」**（超管可见），两个标签页：

- 接入配置：customer、keySecret、面单 Key/Secret、启用开关、模拟开关。密钥全是脱敏显示，留空不改。
- 结算与账号：一行一家快递，四列——快递 / 结算方式（下拉，三选一）/ 账号信息 / 状态。状态直接写「可自动取号」「缺月结账号」「不取号」，不用图标。

**门店侧「可用快递」**：从字典里勾选，勾完显示这家在本店的取号方式，四种之一。没启用的显示「—」。

**订单页发货弹窗**：见 6.1。

权限上这两个页面是分开的：平台侧菜单 `platform:express` 只授超管、只在平台模式可见，门店侧沿用原有的物流菜单。门店看不到也改不了平台密钥——这是第一版最大的问题。


## 9. 还没做的

**打印面单。** `printtask.do` 同一个接口除了单号，还能返回面单文件（`template` + `data`，前端渲染预览后打印）。现在只取了单号，`data` 直接丢掉了。补的时候要做：面单预览弹窗、`mock` 状态下的占位图、打印样式。做完「获取单号」才能改名「打单」。

**轨迹查询。** 凭据（customer/keySecret）已经存好了，接口没写。这是最该补的一块，客户最常问的就是「我的货到哪了」。

**同城配送和到店自提。** 自提要提货码核销，同城要找骑手平台，都还没有具体设计。现在的 `ex_express_config` 是单服务商单行结构，接第二家要改成多行，`uk_provider` 那个唯一键到时候得拆。

**运费模板参与计价。** 见 4.6。
