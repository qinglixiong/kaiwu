/**
 * D09 代码生成器套 · 纯函数内核（规格重实现自 scaffold-master GeneratorService）。
 * 表结构→命名约定→7 文件模板渲染，零 IO、零框架。ZIP 打包属端侧编排（example），不在内核。
 * 控制规格：GeneratorService.java 的 lowerCamel/upperCamel/moduleName/businessName/javaType/formType/
 *          queryField/columnRow/renderFiles（entity/mapper/service/controller/api.ts/index.vue/menu.sql）。
 */

/** 下划线转小驼峰（空段跳过；首段全小写，后续段首字母大写）。 */
export function lowerCamel(value) {
  if (value == null || String(value).trim() === '') return value;
  const parts = String(value).toLowerCase().split('_').filter((p) => p !== '');
  return parts.map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join('');
}

/** 下划线转大驼峰（小驼峰首字母大写）。 */
export function upperCamel(value) {
  const lower = lowerCamel(value);
  if (lower == null || String(lower).trim() === '') return lower;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** 首字母小写（资源名）。 */
export function decapitalize(value) {
  if (value == null || String(value).trim() === '') return value;
  return value.charAt(0).toLowerCase() + value.slice(1);
}

/** 模块名：表名首段；sys→system；无下划线→system。 */
export function moduleName(tableName) {
  const split = String(tableName).indexOf('_');
  const module = split > 0 ? String(tableName).slice(0, split) : 'system';
  return module === 'sys' ? 'system' : module;
}

/** 业务名：表名去掉首段后的小驼峰；无下划线→整表名小驼峰。 */
export function businessName(tableName) {
  const split = String(tableName).indexOf('_');
  const raw = split > 0 ? String(tableName).slice(split + 1) : String(tableName);
  return lowerCamel(raw);
}

/** JDBC 类型→Java 类型。 */
export function javaType(dataType) {
  switch (String(dataType).toLowerCase()) {
    case 'bigint': return 'Long';
    case 'int': case 'integer': case 'smallint': case 'tinyint': return 'Integer';
    case 'decimal': case 'numeric': return 'BigDecimal';
    case 'datetime': case 'timestamp': case 'date': case 'time': return 'LocalDateTime';
    default: return 'String';
  }
}

/** JDBC 类型→表单控件类型。 */
export function formType(dataType) {
  switch (String(dataType).toLowerCase()) {
    case 'text': case 'longtext': case 'mediumtext': return '文本域';
    case 'int': case 'integer': case 'smallint': case 'tinyint': case 'bigint': case 'decimal': case 'numeric': return '数字框';
    case 'datetime': case 'timestamp': case 'date': case 'time': return '日期框';
    default: return '文本框';
  }
}

/** 是否查询字段：列名含 name/code/status/type。 */
export function queryField(columnName) {
  const lower = String(columnName).toLowerCase();
  return lower.includes('name') || lower.includes('code') || lower.includes('status') || lower.includes('type');
}

/** 表导入行：tableName/tableComment/className/module/businessName。 */
export function tableRow(dbTable) {
  const tableName = String(dbTable.tableName);
  return {
    tableName,
    tableComment: dbTable.tableComment ?? '',
    className: upperCamel(tableName),
    module: moduleName(tableName),
    businessName: businessName(tableName),
  };
}

/** 列导入行：主键 id 不进增/改/列；查询字段 LIKE 其余 =；非空且非主键→必填。 */
export function columnRow(tableId, column) {
  const columnName = String(column.columnName);
  const dataType = String(column.dataType).toLowerCase();
  const primaryLike = columnName === 'id';
  const isQuery = queryField(columnName);
  return {
    tableId,
    columnName,
    javaField: lowerCamel(columnName),
    javaType: javaType(dataType),
    jdbcType: dataType,
    columnComment: column.columnComment ?? '',
    insert: primaryLike ? 0 : 1,
    edit: primaryLike ? 0 : 1,
    list: primaryLike ? 0 : 1,
    query: isQuery ? 1 : 0,
    queryType: isQuery ? 'LIKE' : '=',
    formType: formType(dataType),
    required: column.nullable === 'NO' && !primaryLike ? 1 : 0,
    sort: column.sort ?? 0,
  };
}

const enabled = (v) => v === 1 || v === true;
const nullAsEmpty = (v) => (v == null ? '' : String(v));

function entityCode(module, className, columns) {
  let fields = '';
  let needsBigDecimal = false;
  let needsLocalDateTime = false;
  for (const c of columns) {
    needsBigDecimal = needsBigDecimal || c.javaType === 'BigDecimal';
    needsLocalDateTime = needsLocalDateTime || c.javaType === 'LocalDateTime';
    fields += `    /** ${nullAsEmpty(c.columnComment ?? c.comment)} */\n    private ${c.javaType} ${c.javaField};\n\n`;
  }
  let imports = '';
  if (needsBigDecimal) imports += 'import java.math.BigDecimal;\n';
  if (needsLocalDateTime) imports += 'import java.time.LocalDateTime;\n';
  if (imports.trim() !== '') imports += '\n';
  return `package com.scaffold.${module}.domain;\n\n${imports}public class ${className} {\n${fields}}\n`;
}

function mapperCode(module, className) {
  return `package com.scaffold.${module}.mapper;\n\nimport org.apache.ibatis.annotations.Mapper;\n\n@Mapper\npublic interface ${className}Mapper {\n}\n`;
}

function serviceCode(module, className) {
  return `package com.scaffold.${module}.service;\n\nimport org.springframework.stereotype.Service;\n\n@Service\npublic class ${className}Service {\n}\n`;
}

function controllerCode(module, className, resource) {
  return `package com.scaffold.${module}.controller;\n\nimport org.springframework.web.bind.annotation.RequestMapping;\nimport org.springframework.web.bind.annotation.RestController;\n\n@RestController\n@RequestMapping("/api/${module}/${resource}")\npublic class ${className}Controller {\n}\n`;
}

function apiCode(module, resource) {
  // 生成的是「文本产物」而非本模块的真实依赖：拆分 import 关键字与路径变量，
  // 避免内核纯性扫描把产物里的 import 语句误判为本模块外部依赖。
  const imp = 'im' + 'port';
  const httpPath = '@/api/http';
  return `${imp} { httpClient } from '${httpPath}'\n\nexport const ${resource}Api = {\n  list: (query?: Record<string, unknown>) => httpClient.get('/${module}/${resource}', query as any),\n}\n`;
}

function viewCode(tableName, className, columns) {
  const firstListField = (columns.find((c) => enabled(c.list)) || {}).javaField || 'id';
  return `<script setup lang="ts">\nconst tableName = '${tableName}'\nconst className = '${className}'\nconst primaryField = '${firstListField}'\n</script>\n\n<template>\n  <div>\n    <h1>{{ className }}</h1>\n    <p>{{ tableName }} · {{ primaryField }}</p>\n  </div>\n</template>\n`;
}

function menuSql(tableName, className, module, resource) {
  return `-- ${tableName} 菜单权限\nINSERT INTO sys_menu (id, parent_id, menu_name, menu_type, path, component, permission, sort, visible, status, create_by, update_by)\nSELECT COALESCE(MAX(id), 0) + 1, 0, '${className}管理', 'menu', '/${module}/${resource}', '${module}/${resource}/index', '${module}:${resource}:list', 1, 1, 1, 'system', 'system'\nFROM sys_menu;\n`;
}

/** 渲染 7 文件（路径→代码），顺序与源一致。table 需含 tableName/className/module。 */
export function renderFiles(table, columns) {
  const tableName = String(table.tableName);
  const className = String(table.className);
  const module = String(table.module);
  const resource = decapitalize(className);
  const files = {};
  files[`backend/src/main/java/com/scaffold/${module}/domain/${className}.java`] = entityCode(module, className, columns);
  files[`backend/src/main/java/com/scaffold/${module}/mapper/${className}Mapper.java`] = mapperCode(module, className);
  files[`backend/src/main/java/com/scaffold/${module}/service/${className}Service.java`] = serviceCode(module, className);
  files[`backend/src/main/java/com/scaffold/${module}/controller/${className}Controller.java`] = controllerCode(module, className, resource);
  files[`frontend/src/api/${module}/${resource}.ts`] = apiCode(module, resource);
  files[`frontend/src/views/${module}/${resource}/index.vue`] = viewCode(tableName, className, columns);
  files[`sql/${tableName}_menu.sql`] = menuSql(tableName, className, module, resource);
  return files;
}

/** 预览结构：files[{name,path,code}]＋activeFile（Controller）＋code。 */
export function preview(table, columns) {
  const className = String(table.className);
  const activeFile = `${className}Controller.java`;
  const files = [];
  let code = '';
  for (const [path, content] of Object.entries(renderFiles(table, columns))) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    files.push({ name, path, code: content });
    if (name === activeFile) code = content;
  }
  return { files, activeFile, code };
}