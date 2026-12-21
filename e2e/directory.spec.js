import { test, expect } from '@playwright/test';

// Keep browser tests independent of production accounts. The API tests exercise
// the same cursor, totals, filtering and active profile against SQLite.
for (const width of [1366,390]) {
  test('Daftar pengguna, pencarian dan fokus pada lebar '+width,async ({page})=>{
    await page.setViewportSize({width,height:width===390?844:768});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const base=await (await page.request.get('/api/bootstrap')).json();
    const users=Array.from({length:23},(_,i)=>({
      id:'fixture-'+i,name:i===22?'Pengelola Uji':'Pelajar '+(i+1),email:'user'+i+'@example.org',
      role:i===22?'admin':'learner',createdAt:'2026-01-01',
      stats:{passed:0,sessions:0,avgPercent:null,lastActivity:null}
    }));
    const owner={...users.at(-1),epoch:0,progress:{},history:[]};
    const list=(params=new URLSearchParams())=>{
      const q=params.get('q')?.toLowerCase()||'', role=params.get('role');
      const found=users.filter(u=>(!role||role===u.role)&&u.name.toLowerCase().includes(q));
      const start=params.has('before')?20:0;
      return {users:found.slice(start,start+20),total:found.length,
        next:found.length>start+20?{before:'2026-01-01',id:'fixture-19'}:null};
    };
    await page.route('**/api/bootstrap',route=>route.fulfill({json:{
      ...base,...list(),currentUser:owner,currentUserId:owner.id,
      summary:{admins:1,learners:22,activity:[]}
    }}));
    await page.route('**/api/admin/users*',route=>route.fulfill({json:list(new URL(route.request().url()).searchParams)}));
    await page.goto('/');
    await page.locator('#account-toggle').click();
    await page.getByRole('menuitem',{name:'Ruang pengelola'}).click();
    await expect(page.locator('.ll-stat')).toHaveCount(4);
    await expect(page.locator('.ll-inventory')).toContainText('Kuis lengkap');
    await expect(page.locator('.ll-stats')).toContainText('Ada rekaman');
    await page.locator('.ll-nav button').filter({hasText:'Cadangan Data'}).click();
    await page.getByRole('button',{name:'Uji koneksi'}).click();
    await expect(page.locator('#connection-test')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#connection-test')).not.toBeVisible();
    await page.locator('.ll-nav button').filter({hasText:'Pengguna'}).click();
    const rows=page.locator('#admin-results article');
    await expect(rows).toHaveCount(20);
    await page.locator('#admin-users-show-more').click();
    await expect(rows).toHaveCount(23);
    await expect(page.locator('#admin-users-list-end')).toBeFocused();
    const input=page.getByLabel('Cari pengguna',{exact:true});
    await input.fill('Pelajar 22');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Pelajar 22');
    await expect(input).toBeFocused();
    await input.clear();
    await page.getByLabel('Saring pengguna menurut jenis akun').selectOption('admin');
    await expect(rows).toContainText('Pengelola Uji');
    await expect(rows.getByRole('combobox')).toBeDisabled();
    expect(errors).toEqual([]);
  });
}
