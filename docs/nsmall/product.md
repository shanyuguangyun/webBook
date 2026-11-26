# 商品管理


## 1. 商品模块

### 1.1 介绍
> * 电商系统的商品模块基本都比较成熟，主要是商品、sku、一些规格、一些上下架是否可退款之类的配置。
> * 有些公司喜欢叫productXXX表，有些公司喜欢叫goodsXXX,这个无需纠结，我之所以喜欢叫product是因为我第一家电商公司的表设计就是productXXX。我已经很习惯了这种叫法设计。
> * 由于商品的信息是到时候要在订单里显示的，首先肯定是不作物理删除，然后显示的时候可以在订单表子项里显示具体的商品冗余信息，链接查看商品的时候可以和抖音商城一样，提示商品不存在了。

### 1.2 表设计
> 商品主表
```sql
DROP TABLE IF EXISTS `pd_product`;
CREATE TABLE IF NOT EXISTS `pd_product` (
  `id`                BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`           BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `category_id`       BIGINT         NOT NULL COMMENT '所属分类ID（关联 pd_category.id）',
  `name`              VARCHAR(100)   NOT NULL COMMENT '商品名称',
  `code`              VARCHAR(64)    DEFAULT NULL COMMENT '商品编码（货号）',
  `description`       TEXT           COMMENT '商品描述',
  `share_description` VARCHAR(255)   DEFAULT NULL COMMENT '分享描述（分享到社交平台时展示）',
  `detail`            TEXT           COMMENT '商品详情（富文本）',
  `cover_image`       VARCHAR(255)   DEFAULT NULL COMMENT '封面图 URL',
  `video`             VARCHAR(255)   DEFAULT NULL COMMENT '商品视频 URL',
  `type`              TINYINT        NOT NULL DEFAULT 1 COMMENT '商品类型：1=实体 / 0=虚拟',
  `status`            TINYINT        NOT NULL DEFAULT 1 COMMENT '上下架状态：1=上架 / 0=下架',
  `sales_count`       INT            NOT NULL DEFAULT 0 COMMENT '销量（汇总自 SKU）',
  `has_sku`           TINYINT        NOT NULL DEFAULT 0 COMMENT '是否有规格：1=多规格 / 0=单规格',
  `create_time`       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`           TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_category_id` (`category_id`),
  KEY `idx_status` (`status`),
  KEY `idx_code` (`code`),
  KEY `idx_name` (`name`),
  KEY `idx_create_time` (`create_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '商品主表';
```
> 商品sku表，这里的设计是每个商品即便是单sku的，也会有一条sku记录。然后主表的has_sku是0。然后default_sku是1。 多规格的则对应多sku记录。
```sql
DROP TABLE IF EXISTS `pd_product_sku`;
CREATE TABLE IF NOT EXISTS `pd_product_sku` (
  `id`             BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`        BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `product_id`     BIGINT         NOT NULL COMMENT '所属商品ID（关联 pd_product.id）',
  `sku_code`       VARCHAR(64)    DEFAULT NULL COMMENT 'SKU 编码（条码）',
  `spec_values`    VARCHAR(255)   DEFAULT NULL COMMENT '规格组合展示文本，如 白|M；单规格商品为空',
  `cover`          VARCHAR(255)   DEFAULT NULL COMMENT 'SKU 封面图 URL',
  `stock`          INT            NOT NULL DEFAULT 0 COMMENT '库存数量',
  `offline_stock`  INT            NOT NULL DEFAULT 0 COMMENT '线下库存（门店/仓库）',
  `sales_count`    INT            NOT NULL DEFAULT 0 COMMENT '销量',
  `purchase_price` DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '采购价（元）',
  `price`          DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '售价（元）',
  `default_sku`    TINYINT        NOT NULL DEFAULT 0 COMMENT '是否默认 SKU：1=是 / 0=否（列表展示价/库存取默认）',
  `create_time`    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`        TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_product_id` (`product_id`),
  KEY `idx_product_id_default` (`product_id`, `default_sku`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '商品SKU表';
```

> 商品设置表，这里之所以要分表，是因为我的设计理念里，除非是做OLAP，不然一张表的字段不宜过多，不好记忆。同时查询效率也更高。
```sql
DROP TABLE IF EXISTS `pd_product_setting`;
CREATE TABLE IF NOT EXISTS `pd_product_setting` (
  `id`                  BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`             BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `product_id`          BIGINT         NOT NULL COMMENT '所属商品ID（关联 pd_product.id）',
  `line_price`          DECIMAL(10, 2) DEFAULT NULL COMMENT '划线价（原价）',
  `weight`              DECIMAL(10, 3) DEFAULT NULL COMMENT '重量（kg）',
  `stock_deduct_mode`   TINYINT        NOT NULL DEFAULT 1 COMMENT '库存扣减方式：1=下单扣减/2=支付扣减',
  `on_shelf_mode`       TINYINT        NOT NULL DEFAULT 1 COMMENT '上架方式：1=手动上架/2=定时上架',
  `on_shelf_time`       DATETIME       DEFAULT NULL COMMENT '定时上架时间',
  `refundable`          TINYINT        NOT NULL DEFAULT 1 COMMENT '是否可退款：1=是/0=否',
  `shipping_fee_mode`   TINYINT        NOT NULL DEFAULT 1 COMMENT '运费收取方式：1=固定运费/2=运费模板',
  `support_express`     TINYINT        NOT NULL DEFAULT 1 COMMENT '是否支持快递：1=是/0=否',
  `support_self_pickup` TINYINT        NOT NULL DEFAULT 0 COMMENT '是否支持自提：1=是/0=否',
  `support_same_city`   TINYINT        NOT NULL DEFAULT 0 COMMENT '是否支持同城：1=是/0=否',
  `show_stock`          TINYINT        NOT NULL DEFAULT 1 COMMENT '详情页是否显示库存：1=显示/0=隐藏',
  `create_time`         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`             TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_id` (`product_id`),
  KEY `idx_create_time` (`create_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '商品设置表';
```

> 商品规格表，每个sku对应的规格，比如某个商品是  杯子 颜色 红/黑， 容量 350ml/500ml。 这样多规格组成了具体的sku
```sql
DROP TABLE IF EXISTS `pd_spec`;
CREATE TABLE IF NOT EXISTS `pd_spec` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT      NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`        VARCHAR(50) NOT NULL COMMENT '规格名称，如 颜色',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_sort` (`sort`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '规格组表（按门店隔离）';

-- ---------------------------------------------------------------------
-- 7. 全局规格值表（如 颜色 → 白 / 黑）
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `pd_spec_value`;
CREATE TABLE IF NOT EXISTS `pd_spec_value` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT      NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `spec_id`     BIGINT      NOT NULL COMMENT '所属规格组ID（关联 pd_spec.id）',
  `value`       VARCHAR(50) NOT NULL COMMENT '规格值，如 白',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_spec_id` (`spec_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '规格值表（按门店隔离）';

-- ---------------------------------------------------------------------
-- 8. SKU规格值映射表（记录每个 SKU 由哪些全局规格值组合而成）
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS `pd_product_re_spec`;
CREATE TABLE IF NOT EXISTS `pd_product_re_spec` (
  `id`            BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`       BIGINT   NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `product_id`    BIGINT   NOT NULL COMMENT '所属商品ID（关联 pd_product.id）',
  `sku_id`        BIGINT   NOT NULL COMMENT 'SKU ID（关联 pd_product_sku.id）',
  `spec_id`       BIGINT   NOT NULL COMMENT '规格组ID（关联 pd_spec.id）',
  `spec_value_id` BIGINT   NOT NULL COMMENT '规格值ID（关联 pd_spec_value.id）',
  `create_time`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT  NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_sku_spec` (`product_id`, `sku_id`, `spec_id`),
  KEY `idx_product_id` (`product_id`),
  KEY `idx_sku_id` (`sku_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = 'SKU规格值映射表';
```

> 商品图
```sql
DROP TABLE IF EXISTS `pd_product_image`;
CREATE TABLE IF NOT EXISTS `pd_product_image` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `product_id`  BIGINT       NOT NULL COMMENT '所属商品ID（关联 pd_product.id）',
  `url`         VARCHAR(255) NOT NULL COMMENT '图片 URL',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_product_id` (`product_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '商品图片表';

```

> 商品分类
```sql
DROP TABLE IF EXISTS `pd_category`;
CREATE TABLE IF NOT EXISTS `pd_category` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT      NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`        VARCHAR(50) NOT NULL COMMENT '分类名称',
  `parent_id`   BIGINT      NOT NULL DEFAULT 0 COMMENT '父分类ID，0 表示一级分类',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `status`      TINYINT     NOT NULL DEFAULT 1 COMMENT '状态：1=启用 / 0=停用',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_shop_name` (`shop_id`, `name`),
  KEY `idx_parent_id` (`parent_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '商品分类表';
```