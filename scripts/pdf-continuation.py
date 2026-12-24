"""Deterministic, entirely fictional Zhengfang-style test grids (ReportLab)."""
from pathlib import Path
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

folder = Path(__file__).resolve().parents[1] / 'tests/fixtures/pdf'
font = 'STSong-Light'
pdfmetrics.registerFont(UnicodeCIDFont(font))


def generate(name, vertical):
    c = Canvas(str(folder / (name + '.pdf')), pagesize=(870, 920), invariant=1)
    c.setTitle('拾课测试 · 跨页网格')
    c.setAuthor('拾课')

    for page, first, count in [(1, 1, 11), (2, 12, 3)]:
        # The second page has an empty header and, when ruled, a shifted grid.
        left = 64 + (21 if page == 2 and vertical else 0)
        width, top, height = 108, 829, 70
        right, bottom = left + width * 7, top - count * height
        c.setFont(font, 16)
        c.drawString(left - 38, 885, '拾课  /  跨页课表测试')
        c.setFont(font, 10)
        c.drawRightString(right, 885, '合成数据，仅供测试')
        c.setStrokeColorRGB(.32, .42, .55)
        c.setLineWidth(.6)
        c.line(left - 38, top + 32, right, top + 32)
        if page == 1 or vertical:
            for x in [left - 38] + [left + n * width for n in range(8)]:
                c.line(x, top + 32, x, bottom)
        if page == 1:
            c.drawCentredString(left - 19, top + 12, '节次')
            for j, day in enumerate('一二三四五六日'):
                c.drawCentredString(left + (j + .5) * width, top + 12, '星期' + day)
        for i in range(count + 1):
            y = top - i * height
            if i < count:
                c.drawCentredString(left - 19, y - 39, str(i + first))
            c.line(left - 38, y, left, y)
            for j in range(7):
                merged = ((page == 1 and (j, i) in [(1, 3), (1, 4), (4, 7), (4, 8)])
                          or (page == 2 and j in [0, 3] and i in [1, 2]))
                if not merged:
                    c.line(left + j * width, y, left + (j + 1) * width, y)

        def cell(day, start, text):
            c.setFont(font, 8)
            for k, line in enumerate(text.split('\n')):
                assert pdfmetrics.stringWidth(line, font, 8) <= width - 9, line
                c.drawString(left + (day - 1) * width + 5, top - (start - first) * height - 13 - 11 * k, line)

        if page == 1:
            cell(1, 1, '模型入门(1节)16周\n/校区：模拟甲区/教师：\n示例甲/教学班:甲班')
            cell(2, 3, '虚拟制\n图(3-4节)1-10周,\n12-13周/校区:乙区/场\n地:C4-\n305/教\n师:周一\n例,示例乙/考核方式:考查\n/选课备\n注:练习/学\n分:2/课程总学\n时:32\n模型实\n验(3-5节)2-8周(双)\n/教室:模拟室B/教师:示例丙\n/教学班组成:乙班/\n课序号:2')
            cell(5, 7, '\n'.join(
                f'光影工坊(7-9节){weeks}周\n/地点:模拟室{letter}/教\n师:示例{letter}/学分:1\n/课程总学时:16'
                for letter, weeks in [('甲', '1-3'), ('乙', '2-4'), ('丙', '3-6')]))
        else:
            cell(1, 12, '星图观\n测(12-14节)1-9周(单)\n/校区:模拟甲区/场地:\n模拟台A/教师：周二\n例，示例丁/备注:练习\n/课程总学时:15')
            cell(4, 12, 'Software\nEngineering\n(12-14节)2-8周(双)\n/上课教室:D2-107\n/授课教师:示例戊/学分:1')
            c.setFont(font, 10)
            for k, line in enumerate(['实践课程：合成实践 1-17周', '其他课程：合成讲座 1-17周',
                                      '打印时间：2000-01-01', '图例：◇ 为示意符号']):
                c.drawString(left - 38, bottom - 22 - 17 * k, line)
        c.drawRightString(right, 24, f'{page} / 2')
        c.showPage()
    c.save()


generate('continuation', True)
generate('continuation-no-vertical', False)
