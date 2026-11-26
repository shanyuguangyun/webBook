# 门店设计


## 1. 门店体系

### 1.1 介绍
> * 我设计的系统是连锁形式，及所有门店都受同一个实际主体控制，但是各门店之间可能有商品、收款之间的数据隔离，以此知道各个门店的经营状况。
> * 后续数据中，基本都会带上shop_id，以此进行数据隔离。

### 1.2 表设计
```sql
DROP TABLE IF EXISTS `sys_shop`;
CREATE TABLE IF NOT EXISTS `sys_shop` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `name`          VARCHAR(50)  NOT NULL COMMENT '门店名称',
  `code`          VARCHAR(50)  NOT NULL COMMENT '门店编码（唯一）',
  `contact_name`  VARCHAR(50)  DEFAULT NULL COMMENT '联系人',
  `contact_phone` VARCHAR(20)  DEFAULT NULL COMMENT '联系电话',
  `address`       VARCHAR(255) DEFAULT NULL COMMENT '门店地址',
  `sort`          INT          NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `status`        TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1=启用 / 0=停用',
  `create_time`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_status` (`status`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '门店表';
```

## 2. 用户体系

### 2.1 介绍
> * 本系统仅包含两种用户，1.admin。2.普通user。  
> * admin为超管用户，登录后可进入任一门店。（作为超管使用）。
> * 普通user为具体门店的账号。新门店建立后，会自动生成店长、店员两个用户。并且分别对应店长、店员两个角色。

### 2.2 表设计
```sql
DROP TABLE IF EXISTS `sys_user`;
CREATE TABLE IF NOT EXISTS `sys_user` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       DEFAULT NULL COMMENT '所属门店ID（关联 sys_shop.id；NULL=平台账号，非门店员工）',
  `username`    VARCHAR(50)  NOT NULL COMMENT '登录用户名（唯一）',
  `password`    VARCHAR(100) NOT NULL COMMENT '登录密码（BCrypt 加密后存储）',
  `nickname`    VARCHAR(50)  DEFAULT NULL COMMENT '昵称',
  `avatar`      VARCHAR(255) DEFAULT NULL COMMENT '头像 URL',
  `email`       VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  `phone`       VARCHAR(20)  DEFAULT NULL COMMENT '手机号',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '账号状态：1=启用 / 0=禁用',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_email` (`email`),
  KEY `idx_create_time` (`create_time`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '系统用户表';
```

## 3. 权限体系

### 3.1 介绍

> * 目前项目独立运行，未形成系统矩阵，用户、权限都以简单设计实现，采用RBAC模型（RBAC0）。
> * 我的系统理念是不喜欢菜单隐藏，个人认为如果无权限的菜单，则直接打不开显示菜单无权限（加锁图标）即可，而不是制造信息差不显示具体菜单名。这种信息隔离很让系统使用者对系统缺少全局观而降低系统使用效率。
所以我设计里，菜单是全量显示在前端的，但是接口权限是后端控制的。这种实现也很方便。
> * 用户要有系统权限必须有具体角色，然后角色绑定到一系列权限上。同时，一个角色下可以挂载多个用户。当然这些角色都是门店隔离的。


### 3.2 表设计
```sql
DROP TABLE IF EXISTS `sys_role`;
CREATE TABLE IF NOT EXISTS `sys_role` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT       DEFAULT NULL COMMENT '所属门店ID（关联 sys_shop.id；NULL=平台角色，如 ADMIN）',
  `name`        VARCHAR(50)  NOT NULL COMMENT '角色名称',
  `code`        VARCHAR(50)  NOT NULL COMMENT '角色编码（门店内唯一，如 ADMIN）',
  `description` VARCHAR(255) DEFAULT NULL COMMENT '角色描述',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1=启用 / 0=停用',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_shop_code` (`shop_id`, `code`),
  KEY `idx_shop_id` (`shop_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '角色表';

DROP TABLE IF EXISTS `sys_user_role`;
CREATE TABLE IF NOT EXISTS `sys_user_role` (
  `id`          BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `shop_id`     BIGINT   DEFAULT NULL COMMENT '角色所属门店ID（关联 sys_shop.id；NULL=平台角色绑定，如 admin-ADMIN）',
  `user_id`     BIGINT   NOT NULL COMMENT '用户ID（关联 sys_user.id）',
  `role_id`     BIGINT   NOT NULL COMMENT '角色ID（关联 sys_role.id）',
  `create_time` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT  NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_role` (`user_id`, `role_id`),
  KEY `idx_shop_id` (`shop_id`),
  KEY `idx_role_id` (`role_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '用户-角色关联表';

DROP TABLE IF EXISTS `sys_permission`;
CREATE TABLE IF NOT EXISTS `sys_permission` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `parent_id`   BIGINT       NOT NULL DEFAULT 0 COMMENT '父权限ID，0 表示顶级菜单',
  `type`        TINYINT      NOT NULL COMMENT '类型：1=菜单 / 2=功能',
  `code`        VARCHAR(100) NOT NULL COMMENT '权限编码（唯一，如 product:list / product:delete）',
  `name`        VARCHAR(50)  NOT NULL COMMENT '权限名称',
  `path`        VARCHAR(100) DEFAULT NULL COMMENT '路由路径（仅菜单类型填写）',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序值，越小越靠前',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态：1=启用 / 0=停用',
  `create_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`     TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_code` (`code`),
  KEY `idx_parent_id` (`parent_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '权限目录表';

DROP TABLE IF EXISTS `sys_role_permission`;
CREATE TABLE IF NOT EXISTS `sys_role_permission` (
  `id`            BIGINT   NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `role_id`       BIGINT   NOT NULL COMMENT '角色ID（关联 sys_role.id）',
  `permission_id` BIGINT   NOT NULL COMMENT '权限ID（关联 sys_permission.id）',
  `create_time`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `update_time`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `deleted`       TINYINT  NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_role_perm` (`role_id`, `permission_id`),
  KEY `idx_permission_id` (`permission_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '角色-权限关联表';

DROP TABLE IF EXISTS `sys_role_snapshot`;
CREATE TABLE IF NOT EXISTS `sys_role_snapshot` (
    `id`             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键ID',
    `role_id`        BIGINT       NOT NULL COMMENT '角色ID（关联 sys_role.id）',
    `permission_ids` TEXT         NOT NULL COMMENT '权限ID JSON 数组快照，如 [1,2,3]（角色勾选树保存的闭合集合）',
    `create_by`      VARCHAR(50)  DEFAULT NULL COMMENT '操作人用户名（保存/恢复该配置的账号）',
    `pinned`         TINYINT      NOT NULL DEFAULT 0 COMMENT '是否保护：1=保护，自动覆盖时跳过 / 0=普通，满了可被最旧挤掉',
    `create_time`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    `update_time`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    `deleted`        TINYINT      NOT NULL DEFAULT 0 COMMENT '逻辑删除标记：0=未删除 / 1=已删除',
    PRIMARY KEY (`id`),
    KEY `idx_role_id` (`role_id`, `id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci COMMENT = '角色权限快照表';
```

### 3.3 补充
> * RBAC模型的一个痛点是，系统运维或者测试人员在创建角色的时候，角色越建越多，权限越管越乱。一不小心分配错了权限，也不敢回退，因为涉及到角色下所有的人员权限。
所以我针对这个设计了个功能，就是权限历史记录。可以查看5条之前设置的权限记录，以及一键回退功能。其中，保护的记录不会被新记录覆盖掉。如图所示。  

![](./image/permission.png)