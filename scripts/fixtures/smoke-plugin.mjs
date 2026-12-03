export default {
  rules: [
    {
      meta: { name: 'smoke/plugin' },
      create(context) {
        return {
          Program(node) {
            context.report({ node, message: 'package smoke plugin' })
          }
        }
      }
    }
  ]
}
