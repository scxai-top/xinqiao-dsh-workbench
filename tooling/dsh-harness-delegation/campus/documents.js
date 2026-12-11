/* XINQIAO-PROJECT-IDENTITY-BEGIN
 * Project: 鑫桥 · DSH 委派工作台
 * Project copyright (own contributions and modifications): © 2026 湘潭市元构科技有限责任公司
 * Developer / Maintainer: 单蔡鑫 <3239004397@qq.com>
 * Canonical source: https://github.com/scxai-top/xinqiao-dsh-workbench
 * Scope: 原创贡献、项目整合与有权授权的修改部分；第三方声明继续保留。
 * Rights notice: 侵权必究。依适用许可正常使用、修改、分发和商用不受本声明禁止。
 * XINQIAO-PROJECT-IDENTITY-END */
/** File parsing/export reuse npm open-source libraries; no Python/Web server. */
import mammoth from 'mammoth'
import { unzipSync, zipSync, strToU8 } from 'fflate'
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx'

export async function extractDocument(filename, bytes) {
  const suffix = filename.toLowerCase().split('.').at(-1)
  let value = '', notice = ''
  if (['md', 'txt', 'csv'].includes(suffix)) value = new TextDecoder('utf-8').decode(bytes)
  else if (suffix === 'docx') {
    // fflate validates the declared uncompressed sizes before allocating data.
    let total = 0, count = 0
    unzipSync(bytes, { filter(file) {
      total += file.originalSize; count++
      if (count > 1000 || total > 30*1024*1024 || file.originalSize > 12*1024*1024) throw new Error('DOCX 解压大小超出初版限制')
      return false
    } })
    const result = await mammoth.extractRawText({ buffer: bytes })
    value = result.value
    notice = result.messages.length ? 'DOCX 文字提取有兼容提示，请对照原文件检查。' : ''
  } else if (suffix === 'pdf') {
    notice = 'PDF 原件副本已归档；初版不声称已解析。请在 DSH 对话上传并阅读，或导入文字摘录。'
  } else throw new Error('支持 TXT、MD、CSV、DOCX、PDF')
  return { text: value.slice(0, 60000), truncated: value.length > 60000, notice }
}

export async function buildArchive(project, report, files) {
  const provenance = `需求版本：${report.revision}\n生成方式：${report.kind}\n学生确认时间：${project.confirmed.at}\n来源与事实仍需学生核验。\n`
  const markdown = `> ${provenance.replaceAll('\n','\n> ')}\n\n${report.content}`
  const children = []
  const runs = line => line.split(/(\*\*[^*]+\*\*)/u).filter(Boolean).map(s => new TextRun({ text: s.replace(/^\*\*|\*\*$/gu,''), bold: s.startsWith('**') }))
  const headingParagraph = (text, level, size=30) => new Paragraph({
    heading:level,keepNext:true,keepLines:true,
    children:[new TextRun({text,color:'000000',bold:true,size,font:{ascii:'Times New Roman',hAnsi:'Times New Roman',eastAsia:'SimSun'}})],
  })
  children.push(headingParagraph(project.brief.title || '校园项目思路报告',HeadingLevel.TITLE,36))
  for (const line of provenance.trim().split('\n')) children.push(new Paragraph({ children: runs(line) }))
  for (const raw of report.content.split('\n')) {
    const heading = raw.match(/^(#{1,3})\s+(.+)$/u)
    const bullet = raw.match(/^\s*[-*]\s+(.+)$/u)
    if (heading) children.push(headingParagraph(heading[2],[HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3][heading[1].length-1],heading[1].length===1?30:28))
    else children.push(new Paragraph({ children: runs(bullet?.[1] ?? raw), ...(bullet ? { bullet: { level: 0 } } : {}) }))
  }
  children.push(headingParagraph('来源登记与过程记录',HeadingLevel.HEADING_1))
  for (const s of project.sources) children.push(new Paragraph({ children: runs(`[${s.id}] ${s.title}（${s.status}）\n${s.url}\n${s.note}`) }))
  for (const event of project.events) children.push(new Paragraph({ children: runs(`${event.at}\n${event.action}`) }))
  const doc = new Document({ creator: '湘潭市元构科技有限责任公司 / 单蔡鑫 / 鑫桥委派工作台', title: project.brief.title,
    styles: { default: { document: { run: { font: { ascii:'Times New Roman', hAnsi:'Times New Roman', eastAsia:'SimSun' }, size: 24 }, paragraph: { spacing: { after: 120, line: 264 } } } } },
    sections: [{ children }] })
  const word = await Packer.toBuffer(doc)
  const compactProject = { ...project, files: project.files.map(({text,...f})=>f), reports: project.reports.map(({content,...r})=>r) }
  const entries = {
    '01-思路报告.md': strToU8(markdown),
    '02-思路报告.docx': new Uint8Array(word),
    '03-需求与过程记录.json': strToU8(JSON.stringify(compactProject,null,2)),
  }
  for (const f of files) entries[`资料副本/${f.category}/${f.id}-${f.filename}`] = new Uint8Array(f.bytes)
  return Buffer.from(zipSync(entries, { level: 6 }))
}
