import { defineStore } from 'pinia';

export const usePageContextStore = defineStore('pageContext', {
  state: () => ({
    currentPageTitle: 'YetAnotherNote',
  }),
  actions: {
    setCurrentPageTitle(title: string) {
      this.currentPageTitle = title;
    },
  },
});
