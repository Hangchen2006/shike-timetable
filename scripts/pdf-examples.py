"""Generate synthetic fixtures with reportlab, Pillow and pypdf. No student data."""
from pathlib import Path
from secrets import token_urlsafe
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from pypdf import PdfReader, PdfWriter
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
fixtures = root/'tests/fixtures/pdf'
fixtures.mkdir(exist_ok=True, parents=True)
sample = root/'examples/sample-timetable.pdf'
font = 'STSong-Light'
pdfmetrics.registerFont(UnicodeCIDFont(font))

def pdf(path, size=(840, 542)):
    c = Canvas(str(path), pagesize=size, invariant=1, pageCompression=1)
    c.setTitle('拾课 · 课程表示例')
    c.setAuthor('拾课')
    return c

def text(c,x,y,s,size=12,color='#183454',center=False,face=font):
    c.setFont(face,size)
    c.setFillColor(HexColor(color))
    (c.drawCentredString if center else c.drawString)(x,y,s)

def rect(c,x,y,w,h,color,r=0):
    c.setFillColor(HexColor(color))
    c.roundRect(x,y,w,h,r,fill=1,stroke=0)

c = pdf(sample)
rect(c,0,0,840,542,'#f5f8fc')
rect(c,30,476,5,34,'#2360d0',2)
text(c,48,483,'拾课  /  学期课程表',24)
text(c,648,490,'SHIKE    /    TIMETABLE',13,'#2962bb',False,'Helvetica-Bold')
text(c,649,470,'教学示例     ·     第 1 至 16 周',11,'#59718d')
rect(c,30,47,780,402,'#ffffff',11)
rect(c,30,406,780,43,'#193b66',10)
rect(c,30,406,780,16,'#193b66')
text(c,70,423,'节次',13,'#ffffff',True)
for j,d in enumerate('一二三四五'):
    text(c,180+140*j,423,'星期'+d,14,'#ffffff',True)
for i,y in enumerate([344,224,104]):
    text(c,70,y,f'{2*i+1}-{2*i+2} 节',14,'#254979',True)
for y in [286,166]:
    rect(c,30,y,780,1,'#dde6f0')
for x in range(110,810,140):
    rect(c,x,47,1,359,'#dde6f0')

def course(j,y,title,week,teacher,room,fg,bg):
    x=180+j*140
    rect(c,x-63,y-48,126,98,bg,7)
    for offset,s,size in [(25,title,15),(4,week,12),(-15,'教师：'+teacher,11),(-33,'教室：'+room,11)]:
        text(c,x,y+offset,s,size,fg,True)
for k,(name,weeks,detail,ink,tint) in enumerate([
        ('高等数学','1-15周(单)','周一帆  A301','#1f4eaa','#eaf0ff'),
        ('线性代数','2-16周(双)','李老师  B202','#663fa0','#f4eeff')]):
    y=372-54*k
    rect(c,117,y-25,126,51,tint,6)
    text(c,180,y+8,name,13,ink,True)
    text(c,180,y-8,weeks,11,ink,True)
    text(c,180,y-20,'教师：'+detail.split()[0]+'  教室：'+detail.split()[1],9,ink,True)
course(1,226,'大学英语','1-16周','王老师','文科楼205','#116559','#e0f6ee')
course(2,106,'数据结构','1-12周','林老师','机房302','#1f4eaa','#eaf0ff')
course(3,106,'物理实验','3,5,9周','徐老师','实验楼401','#934715','#fff0dd')
course(4,226,'艺术欣赏','4-10周(双)','吴老师','艺术楼105','#663fa0','#f4eeff')
text(c,31,21,'示例数据仅供导入练习，课程、教师和教室均为虚构。',11,'#59718d')
text(c,766,21,'1 / 1',11,'#59718d',True,'Helvetica')
c.save()

for angle in (90,270):
    writer = PdfWriter()
    writer.add_page(PdfReader(sample).pages[0]).rotate(angle)
    writer.write(fixtures/f'rotated-{angle}.pdf')
c=pdf(fixtures/'list.pdf')
for i,values in enumerate([['概率论','星期二','3-4','1-15周(单)','东楼105','周一帆'],['大学英语','周五','7-8','2-16周(双)','西楼603','王老师']]):
    text(c,48,490,'课程清单',18)
    for j,header in enumerate(['科目','上课周几','节次','起止周','教室','导师']):
        text(c,48+j*126,444,header)
        text(c,48+j*126,413,values[j])
    c.showPage()
c.save()
c=pdf(fixtures/'paragraph.pdf')
for i,line in enumerate(['示例学校课程表','大学英语 星期五 第1-2节 1-14周 教师：周一帆 教室：A103','音乐赏析 周三 5-6节 3,5,9周 教室：艺术楼102','请留意教务处通知']):
    text(c,38,471-34*i,line)
c.save()
c=pdf(fixtures/'scan.pdf')
img=Image.new('RGB',(500,140),'white')
ImageDraw.Draw(img).text((12,60),'Example: Math Mon 1-2 A301',fill='black')
c.drawImage(ImageReader(img),56,300)
c.save()
w=PdfWriter()
w.add_page(PdfReader(sample).pages[0])
w.encrypt(token_urlsafe(24))  # Only the password prompt is tested.
w.write(fixtures/'locked.pdf')
c=pdf(fixtures/'over-limit.pdf')
for n in range(21):
    text(c,80,470,str(n+1))
    c.showPage()
c.save()

# Two pages of individually positioned glyphs and merged rows.
c=pdf(fixtures/'merged.pdf')
for day,teacher,name in [('周一 12/21','林老师','离散数学'), ('周二','周一帆','程序设计')]:
    for x,title in [(38,'节次'),(188,day),(385,'周五')]:
        text(c,x,476,title)
    for x,y,value in [(40,423,'第1节'),(40,350,'第2节'),(40,277,'第3节'),(40,204,'第4节')]:
        text(c,x,y,value)
    for j,glyph in enumerate(name):
        text(c,170+j*13,411,glyph)
    text(c,170,392,'1-16周')
    text(c,170,375,'教师：'+teacher)
    text(c,170,359,'教室：A102')
    if day.startswith('周一'):
        text(c,355,265,'写作 3-4节 2-10周(双)')
        text(c,355,250,'教室：文科楼205')
    c.showPage()
c.save()
c=pdf(fixtures/'notice.pdf')
text(c,42,477,'关于学期课程的通知')
text(c,42,443,'请及时关注教务网站。')
c.save()
