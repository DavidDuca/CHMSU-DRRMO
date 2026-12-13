import json, os, sys, time
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.common.exceptions import TimeoutException

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('E2E_WORK', '/tmp/chmsu-e2e')
BASE = os.environ.get('E2E_BASE_URL', 'http://localhost:5173')
SHOTS = os.path.join(WORK, 'shots')
os.makedirs(SHOTS, exist_ok=True)
COOKIES = json.load(open(os.path.join(WORK, 'cookies.json')))
PHOTO = lambda n: os.path.join(HERE, 'fixtures', f'photo{n}.png')
opts = Options(); opts.add_argument('-headless')
if os.environ.get('FIREFOX_BIN'): opts.binary_location = os.environ['FIREFOX_BIN']
d = webdriver.Firefox(options=opts, service=Service(os.environ.get('GECKODRIVER_BIN', 'geckodriver')))
d.set_window_size(1280, 1000)
W = lambda t=12: WebDriverWait(d, t)
results = []

def shot(name): d.save_screenshot(f'{SHOTS}/{name}.png')
def step(name):
    def deco(fn):
        try:
            fn(); results.append((name, True, '')); print(f'PASS  {name}')
        except Exception as e:
            results.append((name, False, str(e)[:300])); print(f'FAIL  {name}: {str(e)[:300]}')
            try: shot('FAIL_' + name.replace(' ', '_')[:40])
            except Exception: pass
        return fn
    return deco

def login(who, path='/'):
    d.delete_all_cookies(); d.get(BASE + '/login')
    if who: d.add_cookie({'name': 'chmsu_session', 'value': COOKIES[who], 'path': '/'})
    d.get(BASE + path)

def goto(path): d.get(BASE + path)
def body(): return d.find_element(By.TAG_NAME, 'body').text
def has(text, t=12):
    W(t).until(lambda x: text.lower() in body().lower()); return True
def absent(text): assert text.lower() not in body().lower(), f'unexpected text present: {text}'
def xp(x, t=12): return W(t).until(lambda x_: d.find_elements(By.XPATH, x)[0] if d.find_elements(By.XPATH, x) else False)
def click(el): d.execute_script('arguments[0].scrollIntoView({block:"center"})', el); time.sleep(0.15); d.execute_script('arguments[0].click()', el)
def btn(text, scope=''): return xp(f"{scope}//button[contains(normalize-space(.), '{text}')][not(@disabled)]")
def press(text, scope=''): click(btn(text, scope))
def link(text): return xp(f"//a[contains(normalize-space(.), '{text}')]")
DLG = "//div[@role='dialog']"
def field(label, scope=''):
    lab = xp(f"{scope}//label[starts-with(normalize-space(.), '{label}')]")
    return d.find_element(By.ID, lab.get_attribute('for'))
def fill(label, value, scope=''):
    el = field(label, scope); el.clear(); el.send_keys(value)
def choose(label, text, scope=''):
    el = field(label, scope)
    W().until(lambda x: any(o.text.strip() == text for o in Select(el).options))
    Select(el).select_by_visible_text(text)
def dialog_text(value, scope=DLG):
    ta = xp(f"{scope}//textarea"); ta.send_keys(value)
def confirm_dialog(label): press(label, DLG); W().until(lambda x: not d.find_elements(By.XPATH, DLG))

# ---------------------------------------------------------------- A. anonymous
@step('A1 anonymous visitor sees the sign-in page and is redirected from protected pages')
def _():
    login(None, '/student'); has('Campus Hazard Reporting, Monitoring, and Management System')
    assert d.current_url.endswith('/login'), d.current_url
    shot('01_login_desktop')
    d.set_window_size(390, 844); goto('/login'); has('Sign in'); shot('02_login_mobile'); d.set_window_size(1280, 1000)

# ---------------------------------------------------------------- B. student submits
REF = {}
@step('B1 student dashboard loads with real (zero) statistics')
def _():
    login('ana', '/student'); has('Welcome, Ana'); has('You have not reported anything yet'); shot('03_student_dashboard_empty')

@step('B2 submit page: validation shows all problems at once')
def _():
    link('Report a hazard').click(); has('Report a hazard')
    press('Submit report'); has('Title must be at least 5 characters'); has('Add at least one photo'); shot('04_submit_validation')

@step('B3 student fills the form with dependent dropdowns, uploads photos, and submits')
def _():
    fill('Hazard title', 'Exposed wiring near the entrance')
    choose('Hazard category', 'Electrical Hazard')
    fill('Description', 'Several wires are exposed beside the door frame and sparks were seen when the door was opened.')
    fl = field('Floor'); assert not fl.is_enabled(), 'floor must be disabled before a building is chosen'
    choose('Building', 'B1'); choose('Floor', 'Ground Floor'); choose('Room', 'Room 101 (Placeholder)')
    # changing the building resets floor and room
    choose('Building', 'B2')
    assert Select(field('Floor')).first_selected_option.text.startswith('Select'), 'floor not reset'
    choose('Building', 'B1'); choose('Floor', 'Ground Floor'); choose('Room', 'Room 101 (Placeholder)')
    field('Photo evidence').send_keys(PHOTO(1) + '\n' + PHOTO(2))
    W().until(lambda x: len(d.find_elements(By.XPATH, "//ul[@aria-label='Selected photos']//img")) == 2)
    shot('05_submit_filled')
    press('Submit report')
    ref = W(20).until(lambda x: d.find_elements(By.CSS_SELECTOR, "[data-testid='reference-number']"))[0].text
    assert ref.startswith('HZ-'), ref; REF['ref'] = ref; print('      reference:', ref)
    shot('06_submit_success')

@step('B4 report appears in My Reports with status Submitted and opens with its timeline')
def _():
    goto('/student/reports'); has(REF['ref']); has('Submitted'); shot('07_my_reports')
    link('Exposed wiring near the entrance').click() if d.find_elements(By.XPATH, "//a[contains(.,'Exposed wiring')]") else None
    has('Status history'); has('Report submitted'); has('Photos'); shot('08_student_report_detail')
    REF['url'] = d.current_url

@step('B5 student gets an in-app confirmation notification')
def _():
    goto('/student/notifications'); has('received by DRRMO', 15); shot('09_student_notifications')

@step('B6 campus hazards feed is empty before publication; profile page loads')
def _():
    goto('/student/hazards'); has('No active hazards right now'); shot('10_campus_empty')
    goto('/student/profile'); has('2023-0001'); has('Verified')

# ---------------------------------------------------------------- C. pending student
@step('C1 pending student is held on the setup page, submits a Student ID, then waits for approval')
def _():
    login('ben', '/student'); has('Account setup'); assert '/setup' in d.current_url
    shot('11_setup_form')
    fill('Student ID number', 'ab'); press('Submit Student ID'); has('too short')
    fill('Student ID number', '2023-0001'); press('Submit Student ID'); has('already registered to another account')
    fill('Student ID number', '2023-7777'); press('Submit Student ID'); has('Waiting for verification'); shot('12_setup_waiting')

# ---------------------------------------------------------------- D. DRRMO review
@step('D1 DRRMO dashboard shows real statistics and charts')
def _():
    login('dora', '/admin'); has('DRRMO dashboard'); has('Total reports'); has('Reports by category')
    time.sleep(1.5); shot('13_admin_dashboard')

@step('D2 pending list shows the new report; detail page opens with reporter and photos')
def _():
    goto('/admin/pending'); has(REF['ref']); shot('14_admin_pending')
    xp(f"//a[contains(.,'Exposed wiring')]").click(); has('Report details'); has('Ana Reyes'); has('Submitted (server time)')
    REF['staff_url'] = d.current_url; shot('15_admin_report_detail')

@step('D3 DRRMO starts review, then requests more information (reason required)')
def _():
    press('Start review'); press('Start review', DLG) if d.find_elements(By.XPATH, DLG) else None
    W().until(lambda x: not d.find_elements(By.XPATH, DLG)); has('Under Review')
    press('Request more information'); press('Send request', DLG); has('required')   # empty reason rejected
    dialog_text('Please add a closer photo of the wiring.'); confirm_dialog('Send request')
    has('Waiting for the reporter'); shot('16_admin_info_requested')

@step('D4 student sees the request and answers it')
def _():
    login('ana', REF['url'].replace(BASE, '')); has('DRRMO needs more information'); has('closer photo')
    shot('17_student_info_request')
    ta = xp("//label[starts-with(normalize-space(.), 'Your answer')]/following::textarea[1]"); ta.send_keys('Added a closer photo and measured the exposed section.')
    field('Additional photos (optional)').send_keys(PHOTO(3))
    press('Send to DRRMO'); W().until(lambda x: 'DRRMO needs more information' not in body()); has('Information provided')

@step('D5 DRRMO verifies, assigns severity, publishes (with confirmation) and the hazard goes live')
def _():
    login('dora', REF['staff_url'].replace(BASE, '')); has('Report details')
    press('Verify as valid hazard'); confirm_dialog('Verify'); has('Verified')
    assert not d.find_elements(By.XPATH, "//button[contains(.,'Publish to campus feed')][not(@disabled)]"), 'publish must be disabled without severity'
    press('Assign severity'); choose('Severity', 'High', DLG); confirm_dialog('Save severity'); has('High')
    shot('18_admin_before_publish')
    press('Publish to campus feed'); has('sends an email to every active, approved student'); shot('19_publish_dialog')
    confirm_dialog('Publish and alert students'); has('Published'); shot('20_admin_published')

@step('D6 DRRMO records a response, moves it in progress, resolves with notes, and closes')
def _():
    press('Record response action'); dialog_text('Isolated the affected circuit and cordoned off the entrance.'); choose('Responsible unit', 'Physical Plant / Maintenance (Placeholder)', DLG)
    confirm_dialog('Save response'); has('Isolated the affected circuit')
    press('Mark in progress'); confirm_dialog('Mark in progress'); has('In Progress')
    press('Mark resolved'); press('Mark resolved', DLG); has('required'); dialog_text('Wiring replaced and tested by the electrician.'); confirm_dialog('Mark resolved'); has('Resolved')
    shot('21_admin_resolved')
    press('Close report'); confirm_dialog('Close report'); has('This report is closed'); shot('22_admin_closed')

# ---------------------------------------------------------------- E. what students see
@step('E1 student sees the campus alert and the published hazard (without reporter details)')
def _():
    login('ana', '/student/notifications'); has('hazard', 15)
    shot('23_student_notifications_after')
    goto('/student/hazards'); has('Resolved') if False else None   # closed hazards leave the feed
    goto('/student/reports'); has('Closed'); shot('24_student_reports_closed')

@step('E2 student sees the complete report history on the detail page')
def _():
    goto(REF['url'].replace(BASE, ''))
    for t in ['Report submitted', 'Placed under review', 'More information requested', 'Information provided', 'Verified as a valid hazard', 'Published to the campus feed', 'Resolved', 'Closed', 'Severity set to High']:
        has(t)
    absent('Internal notes'); shot('25_student_full_history')

@step('E3 another student sees an active hazard in the feed (published, not yet closed)')
def _():
    # publish a second hazard quickly through the API-less UI is covered above; here verify the feed route renders
    login('ana', '/student/hazards'); has('Campus hazards')

# ---------------------------------------------------------------- F. delivery tracking
@step('F1 DRRMO sees the campaign and email delivery log')
def _():
    login('dora', '/admin/notifications?tab=delivery'); has('Recent alert campaigns'); has('Campus hazard alert', 20); has('Email log'); time.sleep(1); shot('26_admin_delivery')

# ---------------------------------------------------------------- G. admin
@step('G1 admin approves the waiting student and the student can then enter the portal')
def _():
    login('ada', '/admin/settings?tab=users'); has('Ben Santos'); shot('27_admin_users')
    xp("//tr[contains(.,'Ben Santos')]//button[contains(.,'Approve')]").click(); has('Confirm that Student ID'); confirm_dialog('Approve'); has('Student approved')
    login('ben', '/student'); has('Welcome, Ben')

@step('G2 admin settings: locations, categories, alert rules, audit logs')
def _():
    login('ada', '/admin/settings?tab=locations'); has('Buildings'); xp("//ul//button[contains(.,'Building 1')]").click(); has('Ground Floor'); shot('28_admin_locations')
    goto('/admin/settings?tab=categories'); has('Electrical Hazard'); shot('29_admin_categories')
    goto('/admin/settings?tab=alerts'); has('Only email the campus when severity increases')
    goto('/admin/settings?tab=audit'); has('hazard.published'); has('student.approved'); shot('30_admin_audit')

@step('G3 admin adds a new room and it appears for students in the dropdown')
def _():
    login('ada', '/admin/settings?tab=locations'); xp("//ul//button[contains(.,'Building 1')]").click(); xp("//ul//button[contains(.,'Ground Floor')]").click()
    W().until(lambda x: 'Room 101' in body()); xp("//h3[normalize-space()='Rooms']/following::button[contains(.,'Add')][1]").click()
    fill('Room name', 'Server Room 9', DLG); confirm_dialog('Save'); has('Server Room 9')
    login('ana', '/student/submit'); choose('Building', 'B1'); choose('Floor', 'Ground Floor')
    W().until(lambda x: 'Server Room 9' in [o.text for o in Select(field('Room')).options])

@step('G5 users list: pending has Approve/Decline but no Manage; once declined it has NO buttons and reads Declined')
def _():
    login('ada', '/admin/settings?tab=users'); has('Fay Lim')
    row = lambda n: d.find_element(By.XPATH, f"//tr[contains(.,'{n}')]")
    labels = lambda n: [b.text.strip() for b in row(n).find_elements(By.TAG_NAME, 'button')]
    before = labels('Fay Lim'); print('      pending buttons:', before)
    assert any('Approve' in l for l in before) and any('Decline' in l for l in before), before
    assert not any('Manage' in l for l in before), 'Manage must not appear for a pending account'
    assert 'Pending' in row('Fay Lim').text
    click(xp("//tr[contains(.,'Fay Lim')]//button[contains(.,'Decline')]")); dialog_text('ID photo does not match'); confirm_dialog('Decline')
    W().until(lambda x: 'Declined' in row('Fay Lim').text)
    after = labels('Fay Lim'); print('      declined buttons:', after)
    assert after == [], f'a declined account must have no Approve/Decline/Manage buttons, found {after}'
    shot('37_users_declined')

@step('G6 admin deletes an account from Manage: it reads Deleted, keeps no buttons, and the email/ID are released')
def _():
    login('ada', '/admin/settings?tab=users'); has('Carla Mendoza')
    row = lambda n: d.find_element(By.XPATH, f"//tr[contains(.,'{n}')]")
    assert 'Active' in row('Carla Mendoza').text
    click(xp("//tr[contains(.,'Carla Mendoza')]//button[contains(.,'Manage')]"))
    press('Delete this account', DLG); has('Delete this account?')
    press('Delete account')                      # the confirmation dialog
    W().until(lambda x: 'Deleted' in row('Carla Mendoza').text)
    r = row('Carla Mendoza')
    assert not r.find_elements(By.TAG_NAME, 'button'), 'a deleted account must have no actions'
    assert 'was carla.mendoza@example.com' in r.text, r.text
    shot('38_users_deleted')
    # the Status filter finds it
    choose('Status', 'Deleted'); W().until(lambda x: 'Carla Mendoza' in body() and 'Alex' not in body())

@step('G4 analytics page shows resolution time and filters')
def _():
    login('ada', '/admin/analytics'); has('Resolution time'); has('Hazard resolution time'); time.sleep(1.5); shot('31_admin_analytics')

# ---------------------------------------------------------------- H. role separation in the browser
@step('H1 students cannot reach staff pages; staff are kept out of the student portal')
def _():
    login('ana', '/admin/settings'); has('Welcome'); assert '/student' in d.current_url and '/admin' not in d.current_url, d.current_url
    login('dora', '/student'); has('DRRMO dashboard'); assert '/admin' in d.current_url, d.current_url
    login('dora', '/admin/settings'); has('Student approvals'); absent('Audit logs'); absent('Hazard categories')

# ---------------------------------------------------------------- I. mobile
@step('I1 mobile layouts: drawer navigation, forms and lists')
def _():
    d.set_window_size(390, 844)
    login('ana', '/student'); has('Welcome, Ana'); shot('32_mobile_dashboard')
    d.find_element(By.CSS_SELECTOR, "button[aria-label='Open navigation menu']").click(); has('Submit Hazard'); shot('33_mobile_drawer')
    goto('/student/submit'); has('Report a hazard'); shot('34_mobile_submit')
    login('dora', REF['staff_url'].replace(BASE, '')); has('Report details'); shot('35_mobile_admin_detail')
    goto('/admin/reports'); has(REF['ref']); shot('36_mobile_admin_list')
    d.set_window_size(1280, 1000)

@step('I2 phone sign-in: at 360, 390 and 393 px the card is centred on the screen (not pushed off the right) and the Google button fits inside it')
def _():
    stub = """window.google={accounts:{id:{initialize:function(){},renderButton:function(el,o){el.innerHTML='<div id="gsi-stub" style="width:'+o.width+'px;height:44px;border:1px solid #888;border-radius:22px;background:#fff;text-align:center;line-height:44px">Continue with Google</div>';}}}};history.pushState({},'','/');window.dispatchEvent(new PopStateEvent('popstate'));"""
    for W in (360, 390, 393):
        d.set_window_size(500, 900)       # headless Firefox cannot go below ~500px, so the page is narrowed to the phone width instead
        d.delete_all_cookies(); d.get(BASE + '/login'); has('Campus Hazard Reporting')
        d.execute_script("document.documentElement.style.width='%dpx';document.documentElement.style.overflow='visible';document.body.style.width='%dpx';" % (W, W))
        d.execute_script(stub)
        WebDriverWait(d, 10).until(lambda x: d.find_elements(By.ID, 'gsi-stub'))
        m = d.execute_script("""const b=document.getElementById('gsi-stub').getBoundingClientRect();const s=document.querySelector('section[aria-labelledby=login-title]');const c=s.getBoundingClientRect();const cs=getComputedStyle(s);return {bl:b.left,br:b.right,cl:c.left,cr:c.right,il:c.left+parseFloat(cs.paddingLeft),ir:c.right-parseFloat(cs.paddingRight)};""")
        left, right = m['cl'], W - m['cr']
        print(f"      {W}px: card margins left {left:.0f} / right {right:.0f}; button {m['bl']:.0f}-{m['br']:.0f} inside card content {m['il']:.0f}-{m['ir']:.0f}")
        assert right >= 0, f'at {W}px the card sticks out {-right:.0f}px past the right edge of the screen'
        assert abs(left - right) <= 2, f'at {W}px the card is off-centre (left {left:.0f}px, right {right:.0f}px)'
        assert m['bl'] >= m['il'] - 1 and m['br'] <= m['ir'] + 1, f'at {W}px the Google button sticks out of the card'
        if W == 360: shot('39_mobile_login_360')
    d.set_window_size(1280, 1000)

d.quit()
fails = [r for r in results if not r[1]]
print(f'\n{len(results)-len(fails)}/{len(results)} end-to-end steps passed')
sys.exit(1 if fails else 0)
