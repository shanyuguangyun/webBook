# NS Mall


## 1. 介紹

> * NS Mall是一个个人项目，包括管理后台、小程序、app三端。
> 本系统是为某一个运营主体下多个门店设计的一套商城系统，如我在本城有三家店，1.陶艺店。2.渔具店。3.可能某个不知名小店。
> 如果我想统一管理这几个门店，查看这些店铺数据以及经营情况等。则本系统可能会派上用场。


## 2. 管理端功能介绍

### 2.1 切换门店
**1. 目前提供一个admin的超级账号，登录之后，可以看到所有门店的经营情况。如图所示**

![](./image/dashboard.png)


**2. 同时在右上角可以进行具体的门店切换。**

![](./image/shop.png)

**3. 切换后，则可以进行具体的门店操作。**

![](./image/shop_detail.png)

### 2.2 上架商品
**1. 新建商品，填写基本信息**

![alt text](./image/product.png)

**2. 设置具体sku** 
![alt text](./image/sku.png)

**3. 设置具体配置**
![alt text](./image/product-setting.png)

### 2.3 订单管理
**1. 订单跟踪、发货、退款等**
![alt text](./image/order.png)

### 2.4 会员管理
**1. 会员登记**
![alt text](./image/member.png)

### 2.5 系统设置
**1. 员工开户**
![alt text](./image/user.png)

**1. 角色授权**
![alt text](./image/role.png)


## 3. 技术栈
> * 目前使用的技术栈包括
>   * Spring Boot 3.4.2
>   * JDK17 
>   * MyBatis-Plus 
>   * Flyway 
>   * Security/JWT 
>   * Vue3 
>   * Vite6 
>   * TS 
>   * Element Plus
>   * Pinia
> * 后续计划以此引入大数据进行OLAP、AI落地场景验证等
> * 整体微服务拆分，目前不打算在这个项目进行，先进行上述OLAP、AI场景的处理。