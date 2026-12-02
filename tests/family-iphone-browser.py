"""Production-build, mobile browser regression. All account and database data is synthetic.

Start Next on 127.0.0.1:3847 after building with
NEXT_PUBLIC_SUPABASE_URL=https://mez-synthetic.supabase.co and
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=synthetic-only. Use CHROMIUM to specify a browser.
"""
import base64
import datetime as dt
import json
import os
import time
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

origin = "http://127.0.0.1:3847"
owner, a, b = "qa-owner", "qa-a", "qa-b"
today = dt.datetime.now(ZoneInfo("Africa/Cairo")).date().isoformat()
spaces = [
    {"id":"space-a","owner_id":owner,"member_id":a,"label":"حساب البيت","accepted_at":"active","revoked_at":None},
    {"id":"space-b","owner_id":owner,"member_id":b,"label":"حساب تجريبي تاني","accepted_at":"active","revoked_at":None},
]
rows = [
    {"id":"paid","space_id":"space-a","kind":"allowance","amount":"7000","currency":"EGP","occurred_on":today,"description":"مدخول مسجل"},
    {"id":"home","space_id":"space-a","kind":"expense","amount":"1800","currency":"EGP","occurred_on":today,"description":"[MEZ:1:home]\nمشتريات البيت","receipt_type":"application/pdf"},
    {"id":"food","space_id":"space-a","kind":"expense","amount":"1300","currency":"EGP","occurred_on":today,"description":"[MEZ:1:food]\nأكل للعيلة"},
    {"id":"school","space_id":"space-a","kind":"expense","amount":"900","currency":"EGP","occurred_on":today,"description":"[MEZ:1:education]\nدروس العيال"},
    {"id":"other","space_id":"space-b","kind":"expense","amount":"811","currency":"EGP","occurred_on":today,"description":"[MEZ:1:personal]\nمصروف تاني خاص"},
]
comments = [
    {"id":"message-id","entry_id":"home","author_side":"owner","body":"تعليق تجريبي في الحساب الأول","created_at":today+"T12:00:00+00:00"}
]

def setup(page, user_id, theme):
    user={"id":user_id,"email":user_id+"@example.test","email_confirmed_at":"2026-11-25T15:00:00Z","aud":"authenticated","user_metadata":{}}
    exp=int(time.time())+3600
    b64=lambda value: base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")
    token=f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub':user_id,'exp':exp})}.c3ludGhldGlj"
    session={"access_token":token,"refresh_token":"qa-refresh","expires_at":exp,"expires_in":3600,"token_type":"bearer","user":user}
    page.add_init_script(f"localStorage.setItem('sb-mez-synthetic-auth-token',{json.dumps(json.dumps(session))}); localStorage.setItem('mezanyati-theme',{json.dumps(theme)});")
    allowed_spaces=[s for s in spaces if user_id in (s["owner_id"],s["member_id"])]
    allowed_ids={s["id"] for s in allowed_spaces}
    allowed_rows=[r for r in rows if r["space_id"] in allowed_ids]

    def respond(route):
        req=route.request
        parsed=urlparse(req.url)
        headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, OPTIONS"}
        def done(payload=None,status=200):
            route.fulfill(status=status,content_type="application/json",headers=headers,body=json.dumps(payload) if status != 204 else "")
        if req.method=="OPTIONS": return done(status=204)
        if req.method!="GET": raise AssertionError("Unexpected write")
        if parsed.path=="/auth/v1/user": return done({"user":user})
        if parsed.path=="/rest/v1/family_spaces": return done(allowed_spaces)
        query=parse_qs(parsed.query)
        if parsed.path=="/rest/v1/family_entries":
            space=query.get("space_id",[""])[0].removeprefix("eq.")
            return done([r for r in allowed_rows if r["space_id"]==space])
        if parsed.path=="/rest/v1/family_purchase_comments":
            entry=query.get("entry_id",[""])[0].removeprefix("eq.")
            if entry not in {r["id"] for r in allowed_rows}: return done([])
            return done([r for r in comments if r["entry_id"]==entry])
        return done({"error":"unmocked"},404)
    page.route("https://mez-synthetic.supabase.co/**",respond)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True,args=["--no-sandbox","--disable-gpu","--disable-dev-shm-usage","--no-zygote"])
    for width,height,theme in [(390,844,"light"),(375,667,"light"),(320,740,"dark")]:
        page=browser.new_page(viewport={"width":width,"height":height},is_mobile=True,has_touch=True,device_scale_factor=1)
        setup(page,a,theme)
        page.goto(origin+"/family")
        expect(page.get_by_role("heading",name="مصروف العيلة")).to_be_visible()
        expect(page.locator(".family-balance-value")).to_contain_text("٣٬٠٠٠")
        assert page.locator(".family-balance progress").evaluate("el=>el.value")==57
        assert page.locator(".family-top li").count()==3
        assert page.locator(".ledger-picker").count()==0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".family-primary").bounding_box()["y"]+44<=height
        assert page.locator(".family-flow.ledger-allowance").evaluate("el=>getComputedStyle(el).color") != page.locator(".family-flow.ledger-expense").evaluate("el=>getComputedStyle(el).color")
        if os.environ.get("SCREENSHOTS"):
            page.screenshot(path=os.path.join(os.environ["SCREENSHOTS"],f"mez-family-{width}-{theme}.png"))
        page.get_by_role("button",name="إضافة مصروف أو فاتورة").click()
        expect(page.get_by_label("البيان")).to_be_focused()
        expect(page.get_by_label("الفاتورة (اختياري)")).to_be_visible()
        page.get_by_role("button",name="المراجعة",exact=True).click()
        page.get_by_role("button",name="شات المصروف: مشتريات البيت").click()
        expect(page.get_by_text("تعليق تجريبي في الحساب الأول")).to_be_visible()
        expect(page.get_by_text("مصروف تاني خاص")).to_have_count(0)
        page.close()
    page=browser.new_page(viewport={"width":390,"height":844})
    setup(page,owner,"light")
    page.goto(origin+"/family")
    expect(page.get_by_role("button",name="راجع المصاريف والفواتير")).to_be_visible()
    expect(page.get_by_role("button",name="إضافة مصروف أو فاتورة")).to_have_count(0)
    page.locator(".ledger-picker > summary").click()
    page.get_by_role("button",name="حساب تجريبي تاني حساب مرتبط").click()
    page.get_by_role("button",name="راجع المصاريف والفواتير").click()
    expect(page.locator(".ledger-rows").get_by_text("مصروف تاني خاص",exact=True)).to_be_visible()
    expect(page.get_by_text("تعليق تجريبي في الحساب الأول")).to_have_count(0)
    page.close()
    browser.close()
print("Mobile RTL: 390px, 375px, and 320px; light/dark, exact EGP totals, rank, progress, receipt flow, family member isolation and owner switching passed.")
