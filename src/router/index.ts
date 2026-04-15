import { createRouter, createWebHistory } from 'vue-router';

import JournalsView from '@/views/JournalsView.vue';
import PageView from '@/views/PageView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/journals',
    },
    {
      path: '/journals',
      name: 'journals',
      component: JournalsView,
    },
    {
      path: '/pages/:pageId',
      name: 'page',
      component: PageView,
      props: true,
    },
  ],
});
