"""Synthetic vector grids for T30/T31. Run with ReportLab from any directory."""
from itertools import accumulate
from pathlib import Path

from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

folder = Path(__file__).resolve().parents[1] / 'tests/fixtures/pdf'
font = 'STSong-Light'
pdfmetrics.registerFont(UnicodeCIDFont(font))

# (column, first period, last period, stacked courses). Keep the expected
# decoded fields separate in tests/fixtures/stroked.json.
daytime = [
    (1, 1, 2, [('造型基础', '1-4', '甲')]),
    (2, 1, 2, [('绘本赏析', '2-8', '乙')]),
    (4, 1, 2, [('版画入门', '1-3', '丙')]),
    (6, 1, 2, [('星球摄影', '3,5,9', '丁')]),
    (1, 3, 5, [('图形构成', '1-4', '戊'), ('光线实验', '5-8', '己')]),
    (3, 3, 5, [('动画基础', '1-5', '庚'), ('动画进阶', '6-9', '辛')]),
    (5, 3, 5, [('材料实验', '1-10,12-13', '壬')]),
    (2, 7, 8, [('影像采集', '1-4', '甲'), ('声音采集', '5-8', '乙'), ('音/画合成', '9-12', '丙')]),
    (4, 7, 8, [('色彩设计', '1-8', '丁')]),
    (7, 7, 8, [('纸艺工坊', '3-6', '戊')]),
    (3, 9, 10, [('相机原理', '4-6', '己')]),
    (5, 9, 10, [('透视练习', '1,3,5', '庚')]),
]
evening = [
    (1, 12, 14, [('星图观测', '1-9周(单)', '辛')]),
    (3, 12, 14, [('夜景构图', '2-8周(双)', '壬')]),
    (4, 12, 14, [('定格动画', '1-5', '甲')]),
    (6, 12, 14, [('镜头分析', '1-6', '乙')]),
]
edge = [(1, 1, 3, [('模型设计', '2-4', '甲')]), (3, 2, 3, [('装帧实验', '1,3,5', '乙')])]


def generate(name, pages, rotated=False):
    c = Canvas(str(folder / (name + '.pdf')), pagesize=landscape(A4), invariant=1)
    c.setTitle('拾课 · 合成描边课表')
    c.setAuthor('拾课')
    if rotated:
        c.setPageRotation(90)

    for first, heights, groups in pages:
        c.saveState()
        if rotated:
            c.translate(A4[0], 0)
            c.rotate(90)
        c.translate(24 if first == 1 else 37, 0)
        width, left, top = 107, 36, 531
        xs = [0] + [left + n * width for n in range(8)]
        ys = [top + 21, top] + [top - h for h in accumulate(heights)]
        c.setFont(font, 13)
        c.drawString(0, top + 34, '拾课   /   描边网格练习')
        c.setFont(font, 9)
        c.drawRightString(xs[-1], top + 34, '虚构数据，仅供测试')
        if name == 'stroked-filled-bg':
            # The background crosses a merged cell. Expanding its outline as
            # borders would cut that cell in two, as would the thin clip below.
            c.setFillGray(.90)
            c.rect(0, top, xs[-1], 21, stroke=0, fill=1)
            c.setFillGray(.95)
            c.rect(0, ys[2], xs[-1], heights[0], stroke=0, fill=1)
            c.addLiteral(f'q 0 {ys[3]} {xs[-1]} 1 re W n Q')
            c.setFillGray(0)
        c.setLineWidth(.55)
        c.setStrokeGray(.32)
        spans = {(day, start - first + 1): end - start + 1 for day, start, end, _ in groups}
        # Disjoint strokes in one path. Include a small curved decoration
        # above the header so skipping curve control points is exercised.
        paths = ['150 568 m 152 572 156 572 158 568 c'] if name == 'stroked-batched-grid' else []
        for col, x in enumerate(xs[:-1]):
            row = 0
            while row < len(ys) - 1:
                end = row + spans.get((col, row), 1)
                right, y, bottom = xs[col + 1], ys[row], ys[end]
                if name == 'stroked-batched-grid':
                    paths.append(f'{x} {bottom} m {right} {bottom} l {right} {y} l')
                    if row == 0:
                        paths.append(f'{x} {y} m {right} {y} l')
                    if col == 0:
                        paths.append(f'{x} {y} m {x} {bottom} l')
                elif name == 'stroked-rotated-90':
                    # Implicit close and fill+stroke, last edge is horizontal.
                    op = ['s', 'b', 'b*', 'h B', 'h B*', 'h S'][(col + row) % 6]
                    c.addLiteral(f'q 1 g {x} {bottom} m {x} {y} l {right} {y} l {right} {bottom} l {op} Q')
                else:
                    c.rect(x, bottom, right - x, y - bottom, stroke=1, fill=0)
                row = end
        if paths:
            c.addLiteral(' '.join(paths) + ' S')

        if first == 1:
            for i, label in enumerate(['节次'] + ['星期' + v for v in '一二三四五六日']):
                if paths and i:
                    # Left-aligned header with baseline on the bottom border.
                    c.drawString(xs[i] + 4, top, label)
                else:
                    c.drawCentredString((xs[i] + xs[i + 1]) / 2, top + 7, label)
        for i in range(len(heights)):
            c.drawCentredString(left / 2, (ys[i + 1] + ys[i + 2]) / 2 - 3, str(i + first))
        c.setFont(font, 8)
        for day, start, end, courses in groups:
            y = ys[start - first + 1] - 10
            for title, weeks, suffix in courses:
                period = '' if groups is edge else f'({start}-{end}节)'
                weeks = weeks if '周' in weeks else weeks + '周'
                lines = [title, period + weeks, f'/场地:模拟室{suffix}/教师:示', '例' + suffix]
                if start == 7:
                    lines += ['/学分', ':3/课程总学时', ':52']
                elif start != 1:
                    lines[-1] += '/学分:3'
                for line in lines:
                    assert pdfmetrics.stringWidth(line, font, 8) < width - 8 and y > ys[end - first + 2], line
                    c.drawString(xs[day] + 4, y, line)
                    y -= 8.8 if start == 7 else 9
                y -= 3
        if first == 12:
            c.drawString(0, ys[-1] - 20, '实践课程：模拟实践 1-3周')
            c.drawString(0, ys[-1] - 35, '其他课程：模拟讲座 4-6周')
        c.restoreState()
        c.showPage()
    c.save()


generate('stroked-2p-14sec', [(1, [32, 24, 15, 15, 77, 15, 15, 180, 92, 15, 15], daytime),
                               (12, [15, 15, 77], evening)], rotated=True)
for suffix in ['filled-bg', 'batched-grid', 'rotated-90']:
    generate('stroked-' + suffix, [(1, [15, 15, 77], edge)], rotated=suffix == 'rotated-90')
