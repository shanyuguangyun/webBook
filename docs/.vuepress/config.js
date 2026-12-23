// 原站点侧边栏：前端/后端/运维手册 三组，所有原目录页面共享
const mainSidebar = [
  {
    title: "前端", // 必要的
    collapsable: false, // 可选的, 默认值是 true,
    sidebarDepth: 2, // 可选的, 默认值是 1
    children: [
      "/front/vue",
      "/front/nvm"
    ],
  },
  {
    title: "后端",
    collapsable: false, // 可选的, 默认值是 true,
    sidebarDepth: 2, // 可选的, 默认值是 1
    children: [
      "/backend/springboot",
      "/backend/threadpool",
      "/backend/logback",
      "/backend/easyexcel",
      "/backend/fdfs",
      "/backend/redis",
      "/backend/hadoop",
      "/backend/elkf",
      "/backend/elasticsearch",
      "/backend/canal",
      "/backend/oraclecdc",
      "/backend/flinkcdc",
      "/backend/kafka",
      "/backend/arthas",
      "/backend/intelij",
      "/backend/problem",
      "/backend/ab",
      "/backend/499",
      "/backend/ssm",
      "/backend/oracle"
    ],
  },
  {
    title: "运维手册",
    collapsable: false, // 可选的, 默认值是 true,
    sidebarDepth: 2, // 可选的, 默认值是 1
    children: [
      "/yunwei/vmware",
      "/yunwei/nginx",
      "/yunwei/linux",
      "/yunwei/vim",
      "/yunwei/supervisor",
      "/yunwei/gitbook",
      "/yunwei/gitlab",
      "/yunwei/jenkins",
      "/yunwei/redis",
      "/yunwei/prometheus",
      "/yunwei/rabbitmq",
      "/yunwei/wiki",
      "/yunwei/wakuang",
    ],
  },
  {
    title: "AI学习",
    collapsable: false, // 可选的, 默认值是 true,
    sidebarDepth: 2, // 可选的, 默认值是 1
    children: [
      "/ai/langchain",
    ],
  },
];

// NS Mall 门店系统文档：全新侧边栏，独立于原站点
const nsmallSidebar = [
  {
    title: "简介",
    collapsable: false,
    sidebarDepth: 2,
    children: [
      "/nsmall/"
    ],
  },
  {
    title: "系统设计",
    collapsable: false,
    sidebarDepth: 2,
    children: [
      "/nsmall/shop",
      "/nsmall/product",
      "/nsmall/order",
      "/nsmall/express",
      "/nsmall/member",
      "/nsmall/other"
    ],
  },
  {
    title: "技术文章",
    collapsable: false,
    sidebarDepth: 2,
    children: [
      "/nsmall/deploy",
      "/nsmall/cos"
    ],
  },
  {
    title: "其他项目",
    collapsable: false,
    sidebarDepth: 2,
    children: [
      "/nsmall/wildfish"
    ],
  }
];

module.exports = {
  base: "/",
  title: "山雨光云小集",
  description: "山雨光云小集",

  plugins: [
    // 图片点击放大（全屏查看），支持滚轮缩放 / Esc 退出
    [
      "@vuepress/plugin-medium-zoom",
      {
        selector: ".theme-default-content img",
        delay: 500,
        options: {
          margin: 24,
          background: "rgba(0, 0, 0, 0.85)",
          scrollOffset: 0,
        },
      },
    ],
  ],

  themeConfig: {
    sidebarDepth: 3,
    nav: [
      { text: "NS Mall", link: "http://mall.linyi.site/", target: "_blank" },
      { text: "NS Mall（C端H5）", link: "http://mall.linyi.site/h5/", target: "_blank" },
      { text: "NS Mall 文档", link: "/nsmall/" },
      { text: "基础知识", link: "https://shanyuguangyun.github.io/gitBook" },
      { text: "LeetCode", link: "https://github.com/shanyuguangyun/leetcode" },
      { text: "GitHub", link: "https://github.com/shanyuguangyun" },
    ],
    sidebar: {
      // 原站点目录：共享 前端/后端/运维手册 三组（与升级前一致）
      "/front/": mainSidebar,
      "/backend/": mainSidebar,
      "/yunwei/": mainSidebar,
      // NS Mall：全新侧边栏
      "/nsmall/": nsmallSidebar,
    },
  },
};
