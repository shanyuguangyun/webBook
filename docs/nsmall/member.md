# 用户模块


## 1. 用户管理

### 1.1 介绍

> * 目前的构想是用户来源主要是两类，一是小程序端来源，二是后期做的app端注册。
> * 小程序来的则需要根据具体的openid或者跨应用的unionid做处理，目前个人申请小程序、域名这些的都有点麻烦，暂时不做这些。
> * 先构想一种，到店消费后，提供手机号码，由店员代注册的模式。


### 1.2 表设计

```sql
CREATE TABLE IF NOT EXISTS `mb_member` (
  `id`           BIGINT         NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`      BIGINT         NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `nickname`     VARCHAR(50)    DEFAULT NULL COMMENT '会员昵称',
  `gender`       TINYINT        NOT NULL DEFAULT 0 COMMENT '性别：0未知/1男/2女',
  `phone`        VARCHAR(20)    NOT NULL COMMENT '手机号（会员登录账号，同店内唯一）',
  `email`        VARCHAR(100)   DEFAULT NULL COMMENT '邮箱',
  `birthday`     DATE           DEFAULT NULL COMMENT '生日',
  `balance`      DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '余额（元）',
  `points`       INT            NOT NULL DEFAULT 0 COMMENT '积分',
  `total_amount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00 COMMENT '累计消费金额（元）',
  `total_orders` INT            NOT NULL DEFAULT 0 COMMENT '累计消费次数',
  `level_id`     BIGINT         DEFAULT NULL COMMENT '会员等级（关联 mb_member_level.id）',
  `remark`       VARCHAR(255)   DEFAULT NULL COMMENT '备注',
  `password`     VARCHAR(100)   DEFAULT NULL COMMENT '登录密码（BCrypt；暂未开放会员端登录）',
  `create_time`  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`      TINYINT        NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_shop_phone` (`shop_id`, `phone`),
  KEY `idx_level_id` (`level_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '会员表';
```

```sql
CREATE TABLE IF NOT EXISTS `mb_member_level` (
  `id`          BIGINT      NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT      NOT NULL COMMENT '所属门店ID（关联 sys_shop.id）',
  `name`        VARCHAR(50) NOT NULL COMMENT '等级名称',
  `sort`        INT         NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `create_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT     NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '会员等级表';
```
