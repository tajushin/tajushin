// ルートの型検査（TypeScript 7 の tsc）が .vue を読めるようにする。.vue の中身の型検査は vue-tsc が行う（tools/vue-tsc/）
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<object, object, unknown>;
  export default component;
}
