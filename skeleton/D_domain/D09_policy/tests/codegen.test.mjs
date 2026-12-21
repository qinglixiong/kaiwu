/**
 * D09 代码生成器套 · 等价证据（纯断言 harness，零 node: 依赖）。
 * control 规格＝scaffold-master GeneratorService 命名/类型映射/列默认/7文件模板。
 */
import {
  lowerCamel, upperCamel, decapitalize, moduleName, businessName,
  javaType, formType, queryField, tableRow, columnRow, renderFiles, preview,
} from '../src/codegen.mjs';

const failures = [];
const ok = (c, m) => { if (!c) failures.push(m); };
const eq = (a, b, m) => ok(Object.is(a, b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

// 命名约定
eq(lowerCamel('sys_user_name'), 'sysUserName', '小驼峰');
eq(lowerCamel('user'), 'user', '单词小驼峰');
eq(upperCamel('biz_product'), 'BizProduct', '大驼峰');
eq(upperCamel('sys_user'), 'SysUser', 'sys 大驼峰');
eq(decapitalize('BizProduct'), 'bizProduct', '首字母小写');
eq(moduleName('sys_user'), 'system', 'sys→system');
eq(moduleName('biz_product'), 'biz', '首段模块');
eq(moduleName('product'), 'system', '无下划线→system');
eq(businessName('biz_product'), 'product', '业务名去首段');
eq(businessName('sys_user_role'), 'userRole', '业务名小驼峰');

// 类型映射
eq(javaType('bigint'), 'Long', 'bigint→Long');
eq(javaType('int'), 'Integer', 'int→Integer');
eq(javaType('decimal'), 'BigDecimal', 'decimal→BigDecimal');
eq(javaType('datetime'), 'LocalDateTime', 'datetime→LocalDateTime');
eq(javaType('varchar'), 'String', 'varchar→String');
eq(formType('text'), '文本域', 'text→文本域');
eq(formType('int'), '数字框', 'int→数字框');
eq(formType('datetime'), '日期框', 'datetime→日期框');
eq(formType('varchar'), '文本框', 'varchar→文本框');
ok(queryField('user_name'), 'name 是查询字段');
ok(queryField('status'), 'status 是查询字段');
ok(!queryField('remark'), 'remark 非查询字段');

// 表导入行
deepEq(tableRow({ tableName: 'biz_product', tableComment: '产品表' }),
  { tableName: 'biz_product', tableComment: '产品表', className: 'BizProduct', module: 'biz', businessName: 'product' }, '表导入行');

// 列导入行：主键 id 不进增改列；name 查询 LIKE；非空必填
const idCol = columnRow(1, { columnName: 'id', dataType: 'bigint', columnComment: '主键', nullable: 'NO', sort: 1 });
eq(idCol.insert, 0, '主键不进新增');
eq(idCol.edit, 0, '主键不进编辑');
eq(idCol.list, 0, '主键不进列表');
eq(idCol.required, 0, '主键非必填');
eq(idCol.javaType, 'Long', '主键 Long');
const nameCol = columnRow(1, { columnName: 'product_name', dataType: 'varchar', columnComment: '名称', nullable: 'NO', sort: 2 });
eq(nameCol.javaField, 'productName', '列小驼峰');
eq(nameCol.query, 1, 'name 查询');
eq(nameCol.queryType, 'LIKE', 'name LIKE');
eq(nameCol.required, 1, '非空必填');
eq(nameCol.insert, 1, '非主键进新增');
const remarkCol = columnRow(1, { columnName: 'remark', dataType: 'varchar', nullable: 'YES', sort: 3 });
eq(remarkCol.query, 0, 'remark 非查询');
eq(remarkCol.queryType, '=', '非查询=');
eq(remarkCol.required, 0, '可空非必填');

// 7 文件渲染
const table = tableRow({ tableName: 'biz_product', tableComment: '产品表' });
const columns = [idCol, nameCol, columnRow(1, { columnName: 'price', dataType: 'decimal', nullable: 'YES', sort: 4 }), columnRow(1, { columnName: 'create_time', dataType: 'datetime', nullable: 'YES', sort: 5 })];
const files = renderFiles(table, columns);
const paths = Object.keys(files);
eq(paths.length, 7, '7 个文件');
ok(paths.includes('backend/src/main/java/com/scaffold/biz/domain/BizProduct.java'), 'entity 路径');
ok(paths.includes('backend/src/main/java/com/scaffold/biz/mapper/BizProductMapper.java'), 'mapper 路径');
ok(paths.includes('backend/src/main/java/com/scaffold/biz/service/BizProductService.java'), 'service 路径');
ok(paths.includes('backend/src/main/java/com/scaffold/biz/controller/BizProductController.java'), 'controller 路径');
ok(paths.includes('frontend/src/api/biz/bizProduct.ts'), 'api 路径');
ok(paths.includes('frontend/src/views/biz/bizProduct/index.vue'), 'view 路径');
ok(paths.includes('sql/biz_product_menu.sql'), 'menu sql 路径');
// entity 含 BigDecimal/LocalDateTime import 与字段
const entity = files['backend/src/main/java/com/scaffold/biz/domain/BizProduct.java'];
ok(entity.includes('import java.math.BigDecimal;'), 'entity BigDecimal import');
ok(entity.includes('import java.time.LocalDateTime;'), 'entity LocalDateTime import');
ok(entity.includes('private String productName;'), 'entity productName 字段');
ok(entity.includes('private Long id;'), 'entity id 字段');
// controller 路由
ok(files['backend/src/main/java/com/scaffold/biz/controller/BizProductController.java'].includes('@RequestMapping("/api/biz/bizProduct")'), 'controller 路由');
// menu sql 权限码
ok(files['sql/biz_product_menu.sql'].includes("'biz:bizProduct:list'"), 'menu 权限码');
// view 首个列表字段（id 不进列表→productName）
ok(files['frontend/src/views/biz/bizProduct/index.vue'].includes("const primaryField = 'productName'"), 'view 首列表字段');

// 预览结构
const pv = preview(table, columns);
eq(pv.activeFile, 'BizProductController.java', '预览默认 Controller');
eq(pv.files.length, 7, '预览 7 文件');
ok(pv.code.includes('class BizProductController'), '预览 code 是 Controller');

// 双跑确定性
deepEq(renderFiles(table, columns), renderFiles(table, columns), '渲染双跑一致');

if (failures.length) throw new Error(`D09 代码生成器套测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);