# 订单管理


## 1. 订单模块

### 1.1 介绍
> * 订单我采用order订单主信息表，order_item订单子项（对应到具体购买的商品）。这种命名非常容易理解和记忆。
> * 后面可能涉及到的因物流方式发生的包裹拆单、以及优惠的零元订单等等细节，这里先不做处理，先把流程跑起来。
> * 由于小程序的搭建是在后面，所以先提供一个模拟建单的入口。

### 1.2 表设计

```sql
CREATE TABLE IF NOT EXISTS `od_order` (
  `id`                BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`           BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `order_no`          VARCHAR(32)    NOT NULL COMMENT '订单号（唯一）',
  `member_id`         BIGINT         DEFAULT NULL COMMENT '会员ID（预留，关联未来会员表）',
  `member_name`       VARCHAR(50)    DEFAULT NULL COMMENT '会员昵称快照',
  `receiver_name`     VARCHAR(50)    NOT NULL COMMENT '收货人姓名（快照）',
  `receiver_phone`    VARCHAR(20)    NOT NULL COMMENT '收货人电话（快照）',
  `receiver_address`  VARCHAR(255)   NOT NULL COMMENT '收货地址（快照）',
  `total_amount`      DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '商品总额（元，明细之和）',
  `discount_amount`   DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '优惠金额（元）',
  `freight_amount`    DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '运费（元）',
  `pay_amount`        DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '实付金额（元）= 总额 - 优惠 + 运费',
  `payment_method`    TINYINT        DEFAULT NULL COMMENT '支付方式：1=微信 / 2=支付宝；NULL=未支付',
  `pay_time`          DATETIME       DEFAULT NULL COMMENT '支付时间',
  `status`            TINYINT        NOT NULL DEFAULT 0 COMMENT '订单状态：0=待付款/1=待发货/2=已发货/3=已完成/4=已取消',
  `refund_status`     TINYINT        NOT NULL DEFAULT 0 COMMENT '退款状态：0=无退款/1=退款申请中/2=退款已拒绝/3=已退款',
  `shipping_company`  VARCHAR(50)    DEFAULT NULL COMMENT '物流公司',
  `shipping_no`       VARCHAR(64)    DEFAULT NULL COMMENT '物流单号',
  `shipping_time`     DATETIME       DEFAULT NULL COMMENT '发货时间',
  `buyer_remark`      VARCHAR(255)   DEFAULT NULL COMMENT '买家备注',
  `cancel_reason`     VARCHAR(255)   DEFAULT NULL COMMENT '取消原因（含退款完成原因）',
  `cancel_time`       DATETIME       DEFAULT NULL COMMENT '取消/退款完成时间',
  `finish_time`       DATETIME       DEFAULT NULL COMMENT '完成时间',
  `create_time`       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`           TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_order_no` (`order_no`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_status` (`status`),
  KEY `idx_refund_status` (`refund_status`),
  KEY `idx_create_time` (`create_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '订单主表';
```

> 订单明细
```sql
CREATE TABLE IF NOT EXISTS `od_order_item` (
  `id`            BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`       BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `order_id`      BIGINT         NOT NULL COMMENT '所属订单ID（关联 od_order.id）',
  `product_id`    BIGINT         NOT NULL COMMENT '商品ID（引用快照）',
  `sku_id`        BIGINT         NOT NULL COMMENT 'SKU ID（引用快照）',
  `product_name`  VARCHAR(100)   NOT NULL COMMENT '商品名称快照',
  `spec_text`     VARCHAR(255)   DEFAULT NULL COMMENT '规格文本快照（如 青瓷|标准；单规格为空）',
  `product_image` VARCHAR(255)   DEFAULT NULL COMMENT '商品图快照',
  `price`         DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '成交单价快照（元）',
  `quantity`      INT            NOT NULL DEFAULT 1 COMMENT '购买数量',
  `total_amount`  DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '小计（单价×数量，元）',
  `create_time`   DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_order_id` (`order_id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '订单明细表';
```

> 订单日志
```sql
CREATE TABLE IF NOT EXISTS `od_order_log` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `order_id`    BIGINT       NOT NULL COMMENT '所属订单ID（关联 od_order.id）',
  `action`      VARCHAR(32)  NOT NULL COMMENT '动作：CREATE/PAY/SHIP/CANCEL/COMPLETE/REFUND_APPLY/REFUND_REJECT/REFUND_SUCCESS',
  `content`     VARCHAR(255) DEFAULT NULL COMMENT '操作内容描述',
  `operator`    VARCHAR(50)  DEFAULT NULL COMMENT '操作人用户名（系统操作写 系统）',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_order_id` (`order_id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '订单操作日志表';

```