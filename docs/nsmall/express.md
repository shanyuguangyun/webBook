# 物流管理


## 1. 物流模块

### 1.1 介绍
> * 物流模块，一般的电商系统可能只会记录具体的物流单号，然后根据具体的物流单号去快递平台或者具体物流公司API查询具体的物流，拿到物流费用这样。
> * 但我恰好呆过电商公司，也在物流公司干了两年左右。那实际上的逻辑是这样的，作为物流公司，它需要去对接如多多、抖音这写大的电商平台，然后这些平台上的订单会根据双方接口对接同步。同时，作为小的电商网站，物流公司不会一家家来对接你，所以你走聚合商，如快递100之类更合适。
> * 但是作为小的电商系统，不需要对接多家平台，只需要对接某一家平台API，最终拿到运费以及运单号即可。（记忆没错的话）
> * 物流这块因为没有具体的对接条件，目前只处理基本设置。用模拟单号即可。
> * 其实我更想接入的是同城配送（找骑手平台等）和线下自提（根据提货码进行核销）。但是还没想好如何设计和对接。

### 1.2 表设计

```sql
-- 1. 快递平台表（店铺级；服务ID/APIKEY/密钥为对接第三方物流 API 的凭据）
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ex_express_platform` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`        VARCHAR(50)  NOT NULL COMMENT '平台名称（如 快递100 / 菜鸟电子面单）',
  `service_id`  VARCHAR(100) DEFAULT NULL COMMENT '服务ID（第三方平台分配）',
  `api_key`     VARCHAR(255) DEFAULT NULL COMMENT 'API KEY',
  `secret`      VARCHAR(255) DEFAULT NULL COMMENT '密钥（仅管理端维护，不透出前端风险自担）',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '快递平台表';
```

```sql
CREATE TABLE IF NOT EXISTS `ex_logistics_company` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`        VARCHAR(50)  NOT NULL COMMENT '物流名称（同店内唯一）',
  `code`        VARCHAR(30)  DEFAULT NULL COMMENT '物流公司编码（对接识别用，如 SF/ZTO）',
  `remark`      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `enabled`     TINYINT      NOT NULL DEFAULT 1 COMMENT '是否启用：1=启用 / 0=停用',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '物流公司表';
```

```sql
CREATE TABLE IF NOT EXISTS `ex_shipping_address` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `sender`      VARCHAR(50)  NOT NULL COMMENT '发货人',
  `phone`       VARCHAR(20)  NOT NULL COMMENT '联系方式',
  `province`    VARCHAR(50)  DEFAULT NULL COMMENT '发货省份',
  `city`        VARCHAR(50)  DEFAULT NULL COMMENT '发货城市',
  `district`    VARCHAR(50)  DEFAULT NULL COMMENT '发货地区（区/县）',
  `detail`      VARCHAR(255) DEFAULT NULL COMMENT '发货详细地址',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '发货地址表';
```

```sql
CREATE TABLE IF NOT EXISTS `ex_freight_template` (
  `id`            BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`       BIGINT      NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`          VARCHAR(50) NOT NULL COMMENT '模板名称',
  `pricing_type`  TINYINT     NOT NULL DEFAULT 1 COMMENT '计价方式：1=按件数 / 2=按重量',
  `is_default`    TINYINT     NOT NULL DEFAULT 0 COMMENT '是否默认模板：1=是 / 0=否（同店内仅一个默认）',
  `delivery_time` INT         NOT NULL DEFAULT 24 COMMENT '发货时间（小时）：4/8/12/24/48/72',
  `free_shipping` TINYINT     NOT NULL DEFAULT 0 COMMENT '是否包邮：1=是 / 0=否',
  `create_time`   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '运费模板表';
```




