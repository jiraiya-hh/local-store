// The Burmese words. Left: the English text as it stands in the program. Right: Burmese.
// {0}, {1} stand for a name, a number or an amount; they may change places.
// To correct a word, change only the right side. tests/words.mjs finds anything missing.

/** Texts of the screens. */
const SCREEN = {
	// Everywhere
	Ks: "ကျပ်",
	baht: "ဘတ်",
	Kyat: "ကျပ်",
	Baht: "ဘတ်",
	Save: "သိမ်းရန်",
	Close: "ပိတ်ရန်",
	Cancel: "ပယ်ဖျက်ရန်",
	"Nothing found.": "ရှာမတွေ့ပါ။",
	"Find by name or code": "အမည် သို့မဟုတ် ကုဒ်ဖြင့် ရှာရန်",
	"{0} left": "{0} ထည် ကျန်",
	"{0} s": "{0} စက္ကန့်",
	"{0} min": "{0} မိနစ်",
	"{0} h": "{0} နာရီ",
	Phone: "ဖုန်း",
	"The store program does not answer. Trying again…": "ဆိုင်ပရိုဂရမ် မတုံ့ပြန်ပါ။ ထပ်ကြိုးစားနေသည်…",
	"The store program does not answer. Please try again.": "ဆိုင်ပရိုဂရမ် မတုံ့ပြန်ပါ။ ထပ်ကြိုးစားပါ။",
	"Please check the numbers.": "ဂဏန်းများကို ပြန်စစ်ပါ။",

	// The five screens
	Orders: "အော်ဒါ",
	"Orders ({0})": "အော်ဒါ ({0})",
	Stock: "ပစ္စည်း",
	Money: "စာရင်း",
	Rate: "ဘတ်ဈေး",
	"Set-up": "ဆက်တင်",

	// Orders and payment
	"New order on this device": "ဒီစက်မှာ အော်ဒါအသစ် ယူရန်",
	"Paid, to send": "ငွေရပြီး၊ ပို့ရန်ကျန်",
	Finished: "ပြီးသွားသော အော်ဒါများ",
	"No open orders.": "လက်ကျန် အော်ဒါ မရှိပါ။",
	"No. {0}": "နံပါတ် {0}",
	"{0} × {1}": "{1} × {0} ထည်",
	"{0} × {1} ({2} returned)": "{1} × {0} ထည် (ပြန်အပ် {2} ထည်)",
	"Given back: {0}": "ပြန်အမ်းပြီး - {0}",
	"= {0} at {1}": "= {0} (ဘတ်ဈေး {1})",
	"Deliver to {0}": "ပို့ရန် - {0}",
	"Deliver to {0} ({1})": "ပို့ရန် - {0} (ပို့ခ {1})",
	"Sent {0}": "ပို့ပြီး - {0}",
	"Take payment": "ငွေယူရန်",
	Return: "ပစ္စည်း ပြန်လက်ခံရန်",
	Sent: "ပို့ပြီးပြီ",
	"Order {0}": "အော်ဒါ {0}",
	"Customer pays in": "ဝယ်သူပေးမည့် ငွေ",
	"ဘတ်ရောင်း ကျပ်ဝယ်, today: 1 baht = … Ks": "ဘတ်ရောင်း ကျပ်ဝယ်၊ အခုဈေး - ၁ ဘတ် = … ကျပ်",
	"ကျပ်ရောင်း ဘတ်ဝယ်, today: 1 baht = … Ks": "ကျပ်ရောင်း ဘတ်ဝယ်၊ အခုဈေး - ၁ ဘတ် = … ကျပ်",
	"Agreed price": "သဘောတူဈေး",
	"Money received": "ဝယ်သူပေးငွေ",
	"{0} missing": "{0} လိုသေးသည်",
	"Change {0}": "ပြန်အမ်းရန် {0}",
	"Change {0} or {1}": "ပြန်အမ်းရန် {0} သို့မဟုတ် {1}",
	"Exact money": "အတိအကျ ပေးသည်",
	Paid: "ငွေရပြီ",
	"With {0} for delivery": "ပို့ခ {0} အပါအဝင်",
	"Write how many kyat one baht is today.": "ဒီနေ့ ၁ ဘတ် ဘယ်နှစ်ကျပ်လဲ ဖြည့်ပါ။",
	"Write the money received.": "ဝယ်သူပေးငွေကို ဖြည့်ပါ။",
	"Return from order {0}": "အော်ဒါ {0} မှ ပြန်လက်ခံရန်",
	"The pieces go back into stock. For an exchange, make a new order afterwards.":
		"ပစ္စည်းများ ဆိုင်ထဲ ပြန်ဝင်မည်။ လဲလိုလျှင် ပြီးမှ အော်ဒါအသစ် ယူပါ။",
	"Return 1": "၁ ထည် ပြန်လက်ခံရန်",
	"Give back": "ဝယ်သူကို ပြန်အမ်းရန်",
	"Cancel order {0}?": "အော်ဒါ {0} ကို ပယ်ဖျက်မလား",
	"Cancel the order": "အော်ဒါ ပယ်ဖျက်ရန်",
	"Its pieces can be sold again.": "ဒီပစ္စည်းများကို ပြန်ရောင်းနိုင်မည်။",

	// The order phone
	"Local Store: order": "ဆိုင် - အော်ဒါ",
	"Back to orders": "အော်ဒါစာရင်းသို့ ပြန်ရန်",
	"Keep a copy of the shop on this phone. It is locked with the owner's password.":
		"ဆိုင်စာရင်း မိတ္တူကို ဒီဖုန်းထဲ သိမ်းထားပါ။ ပိုင်ရှင်၏ စကားဝှက်ဖြင့် ပိတ်ထားသည်။",
	"Save today's backup": "ဒီနေ့ မိတ္တူ သိမ်းရန်",
	"New order": "အော်ဒါအသစ်",
	"Your name": "သင့်အမည်",
	"Deliver this order": "ပို့ပေးရမည့် အော်ဒါ",
	"Name, place and phone number": "အမည်၊ နေရာ၊ ဖုန်းနံပါတ်",
	"Delivery fee, baht": "ပို့ခ (ဘတ်)",
	"Not in the list? Add it here": "စာရင်းထဲ မရှိသေးလျှင် ဒီမှာ ထည့်ရန်",
	"Pieces to sell now": "ယခု ရောင်းမည့် အရေအတွက်",
	"More of it left in the shop, if you know": "ဆိုင်ထဲ ကျန်သေးသော အရေအတွက် (သိလျှင်)",
	"Add to this order": "ဒီအော်ဒါထဲ ထည့်ရန်",
	"Write the item, its price and how many pieces.": "ပစ္စည်းအမည်၊ ရောင်းဈေး၊ အရေအတွက် ဖြည့်ပါ။",
	"This item is already there. Tap it in the list.": "ဒီပစ္စည်း ရှိပြီးသား ဖြစ်သည်။ စာရင်းထဲတွင် နှိပ်ပါ။",
	"Tap Add to this order first, or Close.": "ဒီအော်ဒါထဲ ထည့်ရန် သို့မဟုတ် ပိတ်ရန် ကို အရင်နှိပ်ပါ။",
	Clear: "ရှင်းရန်",
	Send: "ပို့ရန်",
	"Send {0}": "ပို့ရန် {0}",
	"Sending…": "ပို့နေသည်…",
	"Order {0} arrived in {1} s": "အော်ဒါ {0} ရောက်ပြီ ({1} စက္ကန့်)",
	"No stock yet. Add it on the main device.": "ပစ္စည်း မရှိသေးပါ။ ပင်မစက်တွင် ထည့်ပါ။",
	"Write where to deliver, and the fee as a number.": "ပို့ရမည့်နေရာကို ရေးပြီး ပို့ခကို ဂဏန်းဖြင့် ဖြည့်ပါ။",
	"The main device does not answer. Your order is still here: tap Send again.":
		"ပင်မစက် မတုံ့ပြန်ပါ။ အော်ဒါ မပျောက်ပါ၊ ပို့ရန် ကို ထပ်နှိပ်ပါ။",
	"The backup is in this phone's downloads. If the phone asks, choose Keep.":
		"မိတ္တူကို ဒီဖုန်း၏ Downloads ထဲ သိမ်းပြီးပြီ။ ဖုန်းက မေးလျှင် Keep ကို ရွေးပါ။",

	// Stock
	"Add stock": "ပစ္စည်း ထည့်ရန်",
	"From Excel or CSV": "Excel သို့မဟုတ် CSV မှ",
	"In stock: {0} pieces, bought for {1}": "လက်ကျန် {0} ထည်၊ အရင်း {1}",
	"Sold out": "ကုန်ပြီ",
	"Code {0}": "ကုဒ် {0}",
	"{0} in open orders": "{0} ထည် အော်ဒါထဲတွင် ရှိသည်",
	"Selling at {0}": "ရောင်းဈေး {0}",
	"Selling at {0}, cost {1}": "ရောင်းဈေး {0}၊ အရင်း {1}",
	"Buying again today: {0}": "ဒီနေ့ ပြန်ဝယ်လျှင် {0}",
	"Buying again today: {0}. Your price is too low.": "ဒီနေ့ ပြန်ဝယ်လျှင် {0}။ ရောင်းဈေး နည်းလွန်းသည်။",
	Open: "ဖွင့်ရန်",
	"No stock yet. Tap Add stock.": "ပစ္စည်း မရှိသေးပါ။ ပစ္စည်း ထည့်ရန် ကို နှိပ်ပါ။",
	Item: "ပစ္စည်း",
	"Code, if you use one": "ကုဒ် (သုံးလျှင်)",
	Size: "ဆိုဒ်",
	Colour: "အရောင်",
	Pieces: "အရေအတွက်",
	"Price you paid": "ဝယ်ပေးရငွေ",
	for: "ဘယ်လောက်အတွက်",
	"all pieces": "အားလုံးအတွက်",
	"one piece": "၁ ထည်အတွက်",
	in: "ငွေအမျိုးအစား",
	"Transport and other costs for all pieces, Ks": "အားလုံးအတွက် သယ်ယူခနှင့် အခြားစားရိတ် (ကျပ်)",
	"Selling price of one piece, baht": "၁ ထည် ရောင်းဈေး (ဘတ်)",
	"ကျပ်ရောင်း ဘတ်ဝယ်, when you paid: 1 baht = … Ks": "ကျပ်ရောင်း ဘတ်ဝယ်၊ ဝယ်ခဲ့တဲ့နေ့ဈေး - ၁ ဘတ် = … ကျပ်",
	"ဘတ်ရောင်း ကျပ်ဝယ်, on the day you bought: 1 baht = … Ks":
		"ဘတ်ရောင်း ကျပ်ဝယ်၊ ဝယ်ခဲ့တဲ့နေ့ဈေး - ၁ ဘတ် = … ကျပ်",
	"Write the rate to see the gain.": "အမြတ်သိရန် ဘတ်ဈေး ဖြည့်ပါ။",
	"Prices are in baht now. Tap Open and write the price. It was {0}.":
		"ရောင်းဈေးကို ယခု ဘတ်ဖြင့် ထားသည်။ ဖွင့်ရန် ကိုနှိပ်ပြီး ဈေးဖြည့်ပါ။ အရင်ဈေး {0}",
	"All {0}: {1}": "အားလုံး {0} ထည် - {1}",
	"One piece: {0}": "၁ ထည် - {0}",
	"You lose {0} on each piece.": "၁ ထည်လျှင် {0} ရှုံးမည်။",
	"You gain {0} on each piece.": "၁ ထည်လျှင် {0} မြတ်မည်။",
	"Fill in the item, pieces, price paid, rate and selling price.":
		"ပစ္စည်း၊ အရေအတွက်၊ ဝယ်ပေးရငွေ၊ ဘတ်ဈေး၊ ရောင်းဈေးတို့ကို ဖြည့်ပါ။",
	"Saved: {0} × {1}": "သိမ်းပြီး - {1} × {0} ထည်",

	// The cost of an item that was added while selling
	"The cost is not written yet.": "အရင်း မဖြည့်ရသေးပါ။",
	"Added while selling. The cost is not written yet.": "ရောင်းစဉ် ထည့်ခဲ့သည်။ အရင်း မဖြည့်ရသေးပါ။",
	"Write what it cost": "အရင်း ဖြည့်ရန်",
	"Correct the cost": "အရင်း ပြင်ရန်",
	"Price you paid for one piece": "၁ ထည် ဝယ်ဈေး",
	"Add your transport and other costs for one piece to the price.":
		"သယ်ယူခနှင့် အခြားစားရိတ် ရှိလျှင် ၁ ထည်စာကို ဝယ်ဈေးထဲ ပေါင်းထည့်ပါ။",
	"Write the price and the rate.": "ဝယ်ဈေးနှင့် ဘတ်ဈေး ဖြည့်ပါ။",
	"Saved. The gain is counted again, also for pieces already sold.":
		"သိမ်းပြီးပြီ။ ရောင်းပြီးသားများအတွက်ပါ အမြတ်ကို ပြန်တွက်ပြီးပြီ။",

	// One item
	Name: "အမည်",
	Code: "ကုဒ်",
	"Change name or code": "အမည် သို့မဟုတ် ကုဒ် ပြောင်းရန်",
	"Selling price, baht": "ရောင်းဈေး (ဘတ်)",
	"Change price": "ဈေး ပြောင်းရန်",
	"Write a price.": "ဈေး ဖြည့်ပါ။",
	"Pieces that leave without a sale": "မရောင်းဘဲ ထွက်သွားသော အရေအတွက်",
	"Write how many pieces.": "ဘယ်နှစ်ထည်လဲ ဖြည့်ပါ။",
	Damaged: "ပျက်စီး",
	Lost: "ပျောက်ဆုံး",
	"Own use or gift": "ကိုယ်တိုင်သုံး သို့မဟုတ် လက်ဆောင်",
	"Entered by mistake: remove": "မှားထည့်မိသည်၊ ဖယ်ရန်",
	"{0}: {1} pieces, {2} left": "{0} - {1} ထည်၊ {2} ထည် ကျန်",
	"{0}. Together {1}.": "{0}။ စုစုပေါင်း {1}။",
	"{0} at {1}": "{0} (ဘတ်ဈေး {1})",
	"{0}, other costs {1}": "{0}၊ အခြားစားရိတ် {1}",
	"Buy more": "ထပ်ဝယ်ရန်",
	"This changes all sizes and colours of the item. Its stock and sales stay.":
		"ဒီပစ္စည်း၏ ဆိုဒ်နှင့် အရောင်အားလုံး ပြောင်းမည်။ လက်ကျန်နှင့် အရောင်းစာရင်း မပြောင်းပါ။",
	Bought: "ဝယ်ခဲ့သည်များ",

	// From a file. The headings must be words that src/import.rs knows.
	"Add stock from Excel or CSV": "Excel သို့မဟုတ် CSV မှ ပစ္စည်း ထည့်ရန်",
	"The first row needs these headings. The order does not matter.":
		"ပထမအတန်းတွင် ဒီခေါင်းစဉ်များ ပါရမည်။ အစီအစဉ် ကြိုက်သလို ထားနိုင်သည်။",
	Cost: "ဝယ်ဈေး",
	Price: "ရောင်းဈေး",
	Shirt: "ရှပ်အင်္ကျီ",
	"Cost is what one piece cost you. If you paid one price for all pieces of a row, call the column Batch price instead. Price is what you sell one piece for, in baht.":
		"ဝယ်ဈေး ဆိုသည်မှာ ၁ ထည် ဝယ်ဈေး ဖြစ်သည်။ တစ်တန်းလုံးအတွက် တစ်ခါတည်း ပေးခဲ့လျှင် ခေါင်းစဉ်ကို စုစုပေါင်းဈေး ဟု ရေးပါ။ ရောင်းဈေး ဆိုသည်မှာ ၁ ထည် ရောင်းဈေး (ဘတ်) ဖြစ်သည်။",
	"If the costs are not all in one currency or at one rate, add these two columns. If not, the app asks once for the whole file.":
		"ဝယ်ဈေး ငွေအမျိုးအစား သို့မဟုတ် ဘတ်ဈေး မတူလျှင် ဒီခေါင်းစဉ်နှစ်ခု ထပ်ထည့်ပါ။ တူလျှင် ဖိုင်တစ်ခုလုံးအတွက် app က တစ်ခါပဲ မေးမည်။",
	Currency: "ငွေကြေး",
	"Exchange rate": "ဘတ်ဈေး",
	"The rate is how many kyat one baht was on the day you bought. Code and Size may be left out, and Colour can be added.":
		"ဘတ်ဈေး ဆိုသည်မှာ ဝယ်ခဲ့တဲ့နေ့က ၁ ဘတ် ဘယ်နှစ်ကျပ်လဲ ဖြစ်သည်။ ကုဒ်နှင့် ဆိုဒ် မပါလည်း ရသည်။ အရောင် ထည့်နိုင်သည်။",
	"Choose the file": "ဖိုင် ရွေးရန်",
	"Check before adding": "မထည့်မီ စစ်ပါ",
	"The costs are in": "ဝယ်ဈေး ငွေအမျိုးအစား",
	"Rate on the day you bought: 1 baht = … Ks": "ဝယ်ခဲ့တဲ့နေ့ဈေး - ၁ ဘတ် = … ကျပ်",
	"Transport and other costs for the whole file, Ks": "ဖိုင်တစ်ခုလုံးအတွက် သယ်ယူခနှင့် အခြားစားရိတ် (ကျပ်)",
	"Add {0} pieces": "{0} ထည် ထည့်ရန်",
	"Together {0}": "စုစုပေါင်း {0}",
	"Write the rate of the day you bought.": "ဝယ်ခဲ့တဲ့နေ့ ဘတ်ဈေးကို ဖြည့်ပါ။",
	"No row can be used.": "သုံးလို့ရသော အတန်း မရှိပါ။",
	"{0} for all, selling at {1}": "အားလုံး {0}၊ ရောင်းဈေး {1}",
	"{0} for all, one piece costs {1}, selling at {2}":
		"အားလုံး {0}၊ ၁ ထည် အရင်း {1}၊ ရောင်းဈေး {2}",
	'The file says "{0}", but the code {1} is {2}. It goes to {2}.':
		'ဖိုင်ထဲတွင် "{0}" ဟု ရေးထားသော်လည်း ကုဒ် {1} သည် {2} ဖြစ်သည်။ {2} ထဲ ထည့်မည်။',
	"The selling price changes: it is {0} now.": "ရောင်းဈေး ပြောင်းမည်။ လက်ရှိဈေး {0}",
	"Added {0} pieces.": "{0} ထည် ထည့်ပြီးပြီ။",
	"This file was already added on {0}. Adding it again counts everything twice.":
		"ဒီဖိုင်ကို {0} တွင် ထည့်ပြီးသား ဖြစ်သည်။ ထပ်ထည့်လျှင် နှစ်ခါ ရေတွက်မိမည်။",
	"{0} rows will not be added:": "အတန်း {0} ခု ထည့်မည် မဟုတ်ပါ -",
	"The file cannot be opened: {0}": "ဖိုင် ဖွင့်မရပါ - {0}",

	// Gain and loss
	Today: "ဒီနေ့",
	"This month": "ဒီလ",
	"Last month": "ပြီးခဲ့တဲ့လ",
	"This year": "ဒီနှစ်",
	From: "မှ",
	To: "အထိ",
	Gain: "အမြတ်",
	Loss: "အရှုံး",
	"In baht: not known": "ဘတ်ဖြင့် - မသိရ",
	"not known": "မသိရ",
	"ROI {0} in baht, {1} in kyat": "အရင်းအပေါ် အမြတ် (ROI) - ဘတ်ဖြင့် {0}၊ ကျပ်ဖြင့် {1}",
	"100 baht put into what you sold, and into expenses and losses, came back as {0}.":
		"ရောင်းပြီးပစ္စည်း၊ စားရိတ်နှင့် အပျက်အဆုံးအတွက် ၁၀၀ ဘတ် စိုက်ခဲ့ရာ {0} ဘတ် ပြန်ရသည်။",
	"Some purchases, sales or expenses have no baht rate. Save the rate in Rate, and write it when you add stock.":
		"ဘတ်ဈေး မပါသော အဝယ်၊ အရောင်း သို့မဟုတ် စားရိတ် ရှိနေသည်။ ဘတ်ဈေး တွင် သိမ်းပြီး ပစ္စည်းထည့်တိုင်း ဘတ်ဈေး ဖြည့်ပါ။",
	"You have more kyat than before, but it buys fewer baht. Your prices may be too low to buy the same stock again.":
		"ကျပ် ပိုရသော်လည်း ဘတ်ဖြင့်တွက်လျှင် လျော့သွားသည်။ ဒီရောင်းဈေးဖြင့် ပစ္စည်း ပြန်ဝယ်ရန် မလောက်နိုင်ပါ။",
	"How it comes together": "ဘယ်လိုတွက်သလဲ",
	"{0} pieces sold": "ရောင်းပြီး {0} ထည်",
	"{0} pieces have no cost yet, so the real gain is smaller. Open Stock and write what they cost.":
		"{0} ထည် အရင်း မဖြည့်ရသေးပါ။ အမြတ်အစစ်က ဒီထက် နည်းမည်။ ပစ္စည်း တွင် အရင်း ဖြည့်ပါ။",
	"What they had cost": "ထိုပစ္စည်းများ၏ အရင်း",
	"Delivery fees from customers": "ဝယ်သူပေးသော ပို့ခ",
	"Shop expenses": "ဆိုင်စားရိတ်",
	"Damaged, lost, own use": "ပျက်စီး၊ ပျောက်ဆုံး၊ ကိုယ်တိုင်သုံး",
	Invested: "ရင်းနှီးငွေ",
	"New stock bought in this time": "ဒီကာလအတွင်း ဝယ်ထားသော ပစ္စည်း",
	"Stock in the store now, at cost": "ယခု ဆိုင်ထဲရှိ ပစ္စည်း၏ အရင်း",
	"Money in minus money out in this time: {0}. Below zero is normal after buying stock: that money is in the clothes.":
		"ဒီကာလအတွင်း ဝင်ငွေထဲမှ ထွက်ငွေ နုတ်လျှင် {0}။ ပစ္စည်းဝယ်ပြီးစ အနုတ်ပြခြင်းသည် ပုံမှန်ဖြစ်သည်။ ငွေသည် အဝတ်အစားထဲ ရောက်နေသည်။",
	"Choose the first and the last day.": "စမည့်ရက်နှင့် ဆုံးမည့်ရက် ရွေးပါ။",
	"Write down": "စာရင်းသွင်းရန်",
	"Gain and loss": "အမြတ် အရှုံး",
	"Shop expense": "ဆိုင်စားရိတ်",
	"Damaged or lost": "ပျက်စီး၊ ပျောက်ဆုံး",
	"Own use": "ကိုယ်တိုင်သုံး",
	Cash: "ငွေ",
	Clothes: "အဝတ်အစား",
	"Left after own use": "ကိုယ်တိုင်သုံး နုတ်ပြီး ကျန်",
	"This is not a loss of the shop. The report shows it after the gain.":
		"ဆိုင်အရှုံးအဖြစ် မတွက်ပါ။ အမြတ်၏ အောက်တွင် သီးသန့် ပြမည်။",
	"What happened": "ဘာဖြစ်သလဲ",
	"Choose the item and write how many pieces.": "ပစ္စည်းရွေးပြီး ဘယ်နှစ်ထည်လဲ ဖြည့်ပါ။",
	"The pieces leave the stock, and what they cost counts as a loss.":
		"ပစ္စည်းကို လက်ကျန်ထဲမှ နုတ်ပြီး အရင်းကို အရှုံးထဲ ထည့်တွက်မည်။",
	"Add an expense": "စားရိတ် ထည့်ရန်",
	For: "ဘာအတွက်",
	Rent: "ဆိုင်ခန်းခ",
	Electricity: "မီတာခ",
	Delivery: "ပို့ခ",
	Other: "အခြား",
	"Note, if you like": "မှတ်ချက် (လိုလျှင်)",
	Amount: "ငွေပမာဏ",
	Day: "ရက်စွဲ",
	"Write the amount.": "ငွေပမာဏ ဖြည့်ပါ။",
	"Buying stock is not an expense here: use Add stock.":
		"ပစ္စည်းဝယ်ခြင်းကို ဒီမှာ မထည့်ပါနှင့်။ ပစ္စည်း ထည့်ရန် ကို သုံးပါ။",
	Remove: "ဖယ်ရန်",
	"None in this time.": "ဒီကာလအတွင်း မရှိပါ။",

	// The calculator, with the words of the baht-kyat page
	"Baht and kyat calculator": "ဘတ် - ကျပ် တွက်ရန်",
	"ဘတ်ရောင်း ကျပ်ဝယ် (baht to kyat)": "ဘတ်ရောင်း ကျပ်ဝယ်",
	"ကျပ်ရောင်း ဘတ်ဝယ် (kyat to baht)": "ကျပ်ရောင်း ဘတ်ဝယ်",
	"Write today's rate below.": "အခု ဘတ်ဈေးကို အောက်တွင် ဖြည့်ပါ။",
	"1 baht = {0} Ks": "၁ ဘတ် = {0} ကျပ်",
	"Write on either side. Each way uses its own rate of today.":
		"ကြိုက်ရာဘက်တွင် ရေးနိုင်သည်။ တစ်ခုစီကို သူ့အခုဈေးဖြင့် တွက်သည်။",
	"Last time and now": "အရင်ဈေးနှင့် အခုဈေး",
	"Last time: {0}": "အရင်တစ်ခါ - {0}",
	"{0} → {1} ({2} Ks, {3}%)": "{0} → {1} ({2} ကျပ်၊ {3}%)",
	"If you have baht, change them now: you get more kyat.":
		"ထိုင်းငွေရှိရင် အခု လဲလိုက်။ မြန်မာကျပ် ပိုရနေတယ်။",
	"If there is no hurry, do not change yet: you get fewer kyat.":
		"အလျင်မလိုရင် မလဲသေးနဲ့။ မြန်မာကျပ် ရတာနည်းသွားပြီ။",
	"The rate is the same. Changing gives what it gave before.":
		"ဈေး မပြောင်းလဲဘူး။ လဲရင်လည်း အရင်အတိုင်းပဲ။",
	"A good time to buy baht: fewer kyat for more baht.":
		"ထိုင်းငွေတွေ ဝယ်သာထားလိုက်တော့။ မြန်မာငွေ နည်းနည်းနဲ့ ထိုင်းငွေများများရမှာ။",
	"Think before buying baht: they cost more now.": "ထိုင်းငွေ ဝယ်ဖို့ စဉ်းစားနဲ့။ ထိုင်းငွေ ဈေးတက်နေတယ်။",
	"The rate is the same. Buying costs what it did before.":
		"ဈေး မပြောင်းလဲဘူး။ ဝယ်ရင်လည်း အရင်အတိုင်းပဲ။",
	"10,000 baht: before {0}, now {1}": "၁၀,၀၀၀ ဘတ် - အရင် {0}၊ အခု {1}",
	"100,000 Ks: before {0}, now {1}": "၁၀၀,၀၀၀ ကျပ် - အရင် {0}၊ အခု {1}",
	"The rate for selling baht is higher than for buying them. Did you mix up the two?":
		"ဘတ်ရောင်းဈေးက ဘတ်ဝယ်ဈေးထက် များနေတယ်။ နှစ်ခု လွဲထည့်မိလား ပြန်စစ်ပါ။",

	// The rate
	"Today's rate": "အခု ဘတ်ဈေး",
	"ကျပ်ရောင်း ဘတ်ဝယ် (you buy baht)": "ကျပ်ရောင်း ဘတ်ဝယ်",
	"ဘတ်ရောင်း ကျပ်ဝယ် (you sell baht), if you want": "ဘတ်ရောင်း ကျပ်ဝယ် (လိုလျှင်)",
	"1 baht = … Ks": "၁ ဘတ် = … ကျပ်",
	"Stock you bought earlier keeps the rate you paid then. Today's rate is used for new sales, new stock and expenses.":
		"အရင်ဝယ်ထားသော ပစ္စည်းများသည် ဝယ်ခဲ့တဲ့နေ့ဈေးအတိုင်း ရှိမည်။ အခုဈေးကို အရောင်းအသစ်၊ ပစ္စည်းအသစ်နှင့် စားရိတ်အတွက် သုံးသည်။",
	"Last saved {0}: buy {1}": "နောက်ဆုံးသိမ်းခဲ့သည် {0} - ဘတ်ဝယ် {1}",
	"Last saved {0}: buy {1}, sell {2}": "နောက်ဆုံးသိမ်းခဲ့သည် {0} - ဘတ်ဝယ် {1}၊ ဘတ်ရောင်း {2}",
	"Write how many kyat one baht is.": "၁ ဘတ် ဘယ်နှစ်ကျပ်လဲ ဖြည့်ပါ။",
	"Rate saved.": "ဘတ်ဈေး သိမ်းပြီးပြီ။",

	// Set-up
	Language: "ဘာသာစကား",
	"Join an order phone": "အော်ဒါယူမည့် ဖုန်း ချိတ်ရန်",
	"Same Wi-Fi, then scan this with the phone's camera.":
		"Wi-Fi တစ်ခုတည်း ချိတ်ပြီး ဖုန်းကင်မရာဖြင့် ဒီပုံကို စကင်ဖတ်ပါ။",
	"No Wi-Fi. Join the shop's Wi-Fi or turn on the hotspot.":
		"Wi-Fi မရှိပါ။ ဆိုင် Wi-Fi ချိတ်ပါ သို့မဟုတ် Hotspot ဖွင့်ပါ။",
	"Is this device always awake?": "ဒီစက် အမြဲ အလုပ်လုပ်နေသလား",
	"Watched since {0} ({1})": "{0} မှစ၍ စောင့်ကြည့်နေသည် ({1})",
	"Breaks: {0}": "ရပ်သွားသည့်အကြိမ် - {0}",
	"{0}: asleep for {1}": "{0} - {1} အိပ်သွားသည်",
	"{0}: stopped for {1}": "{0} - {1} ရပ်နေခဲ့သည်",
	"Times the phone could not reach this device: {0}": "ဖုန်းက ဒီစက်ကို ချိတ်မရသည့်အကြိမ် - {0}",

	// Update
	"App version": "App ဗားရှင်း",
	"This is version {0}.": "အခု ဗားရှင်း {0}",
	"Version {0} is ready.": "ဗားရှင်းအသစ် {0} ရပြီ",
	"This is the newest version.": "နောက်ဆုံး ဗားရှင်း ဖြစ်သည်။",
	"Look for a new version": "ဗားရှင်းအသစ် ရှာရန်",
	"Looking…": "ရှာနေသည်…",
	"Loading the new version: {0}%": "ဗားရှင်းအသစ် ဒေါင်းလုဒ်လုပ်နေသည် - {0}%",
	Update: "Update လုပ်ရန်",
	Later: "နောက်မှ",
	"Update now": "အခု update လုပ်ရန်",
	"Version {0} is ready. Update?": "ဗားရှင်းအသစ် {0} ရပြီ။ update လုပ်မလား။",
	"Save a backup first. Your stock and sales stay on this device.":
		"မိတ္တူ အရင်သိမ်းပါ။ ပစ္စည်းစာရင်းနှင့် ရောင်းစာရင်းများ ဒီစက်ထဲ ဆက်ရှိနေမည်။",
	"It needs internet, about 5 MB. Then Android asks whether to install it. The shop stops for a moment; open the app again afterwards.":
		"အင်တာနက် လိုသည်၊ 5 MB ခန့်။ ပြီးလျှင် Android က ထည့်သွင်းမလား မေးမည်။ ဆိုင်ပရိုဂရမ် ခဏရပ်မည်။ ပြီးလျှင် app ကို ပြန်ဖွင့်ပါ။",
	// Backup
	Backup: "အရန်မိတ္တူ",
	"Make a backup": "မိတ္တူ လုပ်ရန်",
	"Save a backup": "မိတ္တူ သိမ်းရန်",
	"Backup password": "မိတ္တူ စကားဝှက်",
	"Bring back a backup": "မိတ္တူမှ ပြန်ယူရန်",
	"Last backup: {0}, to {1}": "နောက်ဆုံးမိတ္တူ - {0}၊ {1}",
	"There is no backup outside this device yet.": "ဒီစက်အပြင်ဘက်တွင် မိတ္တူ မရှိသေးပါ။",
	"{0} If this device is lost, everything since then is lost.":
		"{0} ဒီစက် ပျောက်လျှင် ထိုအချိန်နောက်ပိုင်း စာရင်းအားလုံး ပျောက်မည်။",
	"At least 8 letters or numbers": "အနည်းဆုံး စာလုံး သို့မဟုတ် ဂဏန်း ၈ လုံး",
	"Use this password": "ဒီစကားဝှက် သုံးရန်",
	"Password saved. It counts for new backups; older files keep the old one.":
		"စကားဝှက် သိမ်းပြီးပြီ။ မိတ္တူအသစ်များအတွက်သာ ဖြစ်သည်။ ဖိုင်အဟောင်းများသည် စကားဝှက်အဟောင်းအတိုင်း ရှိမည်။",
	"Every backup is locked with this password, so a lost phone or a seller cannot read your costs.":
		"မိတ္တူတိုင်းကို ဒီစကားဝှက်ဖြင့် ပိတ်ထားသည်။ ဖုန်းပျောက်လျှင်လည်း အခြားသူ သို့မဟုတ် အရောင်းသမားက သင့်ဝယ်ဈေးကို မမြင်ရပါ။",
	"Write it on paper and keep it at home. Without it nobody can open a backup, not even the maker of this app.":
		"စာရွက်ပေါ်ရေးပြီး အိမ်မှာ သိမ်းထားပါ။ စကားဝှက် မရှိလျှင် မိတ္တူကို ဘယ်သူမှ ဖွင့်မရပါ၊ ဒီ app လုပ်သူလည်း ဖွင့်မရပါ။",
	"Backup saved. Keep it somewhere other than this device.":
		"မိတ္တူ သိမ်းပြီးပြီ။ ဒီစက်မဟုတ်သော နေရာတွင် ထားပါ။",
	"The backup was not saved: {0}": "မိတ္တူ မသိမ်းရသေးပါ - {0}",
	"Bring this back?": "ဒါကို ပြန်ယူမလား",
	"Replace everything here": "ဒီစက်ထဲက အားလုံးကို အစားထိုးရန်",
	"The backup is back. Order phones may need to scan the picture again.":
		"မိတ္တူမှ ပြန်ယူပြီးပြီ။ အော်ဒါယူသော ဖုန်းများ ပုံကို ပြန်စကင်ဖတ်ရန် လိုနိုင်သည်။",
	"State of {0}": "{0} အခြေအနေ",
	"an unknown day": "ရက်စွဲမသိ",
	"{0} items, {1} pieces in stock, {2} paid sales":
		"ပစ္စည်း {0} မျိုး၊ လက်ကျန် {1} ထည်၊ ငွေရပြီးအရောင်း {2} ခု",
	"Everything on this device is replaced. What is here now stays as a copy, so you can go back.":
		"ဒီစက်ထဲက အားလုံးကို အစားထိုးမည်။ လက်ရှိစာရင်းကို မိတ္တူအဖြစ် သိမ်းထားမည်၊ ပြန်ယူနိုင်သည်။",
	"From a backup file, for example after a lost or broken device:":
		"မိတ္တူဖိုင်မှ (စက်ပျောက် သို့မဟုတ် ပျက်လျှင်) -",
	"Or a copy on this device, after a mistake:": "သို့မဟုတ် ဒီစက်ထဲက မိတ္တူမှ (မှားလုပ်မိလျှင်) -",
	"{0}, before bringing back": "{0}၊ ပြန်မယူမီ",
	"Password of this backup": "ဒီမိတ္တူ၏ စကားဝှက်",
	Password: "စကားဝှက်",
	"Open the backup": "မိတ္တူ ဖွင့်ရန်",
};

/** Messages from the program on the main device. */
const MESSAGES = {
	"GitHub cannot be reached. Is there internet?": "GitHub သို့ ချိတ်မရပါ။ အင်တာနက် ရှိမရှိ စစ်ပါ။",
	"The new version could not be loaded. Please try again.":
		"ဗားရှင်းအသစ် ဒေါင်းလုဒ်လုပ်မရပါ။ ထပ်ကြိုးစားပါ။",
	"Android did not install the new version.": "Android က ဗားရှင်းအသစ် မထည့်သွင်းခဲ့ပါ။",
	"There is not enough space on this device.": "ဒီစက်တွင် နေရာလွတ် မလုံလောက်ပါ။",
	"Only the main device can do this.": "ပင်မစက်တွင်သာ လုပ်နိုင်သည်။",
	"Scan the picture on the main device again.": "ပင်မစက်ပေါ်က ပုံကို ပြန်စကင်ဖတ်ပါ။",
	"The main device could not save this: {0}": "ပင်မစက်တွင် သိမ်းမရပါ - {0}",
	"This data was made by a newer Local Store. Please update the app first.":
		"ဒီစာရင်းကို app ဗားရှင်းအသစ်ဖြင့် လုပ်ထားသည်။ app ကို အရင် update လုပ်ပါ။",
	"Choose at least one item.": "အနည်းဆုံး ပစ္စည်းတစ်ခု ရွေးပါ။",
	"Write where to deliver.": "ပို့ရမည့်နေရာ ရေးပါ။",
	"Check the delivery fee.": "ပို့ခကို ပြန်စစ်ပါ။",
	"This item is no longer sold.": "ဒီပစ္စည်း မရောင်းတော့ပါ။",
	"Only {0} left: {1}": "{1} - {0} ထည်သာ ကျန်တော့သည်",
	"Check the agreed price.": "သဘောတူဈေးကို ပြန်စစ်ပါ။",
	"The money received is less than the price.": "ဝယ်သူပေးငွေက ဈေးထက် နည်းနေသည်။",
	"The agreed price cannot be higher than the full price.": "သဘောတူဈေးသည် မူရင်းဈေးထက် မများရပါ။",
	"Write how many kyat one baht is today.": "ဒီနေ့ ၁ ဘတ် ဘယ်နှစ်ကျပ်လဲ ဖြည့်ပါ။",
	"Choose baht or kyat.": "ဘတ် သို့မဟုတ် ကျပ် ရွေးပါ။",
	"The agreed price is less than the delivery fee.": "သဘောတူဈေးက ပို့ခထက် နည်းနေသည်။",
	"This order is already paid or cancelled.": "ဒီအော်ဒါ ငွေရပြီးသား သို့မဟုတ် ပယ်ဖျက်ပြီးသား ဖြစ်သည်။",
	"This order is already sent.": "ဒီအော်ဒါ ပို့ပြီးသား ဖြစ်သည်။",
	"This order is not paid.": "ဒီအော်ဒါ ငွေမရသေးပါ။",
	"This return is already saved.": "ပြန်လက်ခံမှုကို သိမ်းပြီးသား ဖြစ်သည်။",
	"That is more than was sold.": "ရောင်းခဲ့သည်ထက် များနေသည်။",
	"Write the name of the item.": "ပစ္စည်းအမည် ရေးပါ။",
	"Write how many pieces.": "ဘယ်နှစ်ထည်လဲ ဖြည့်ပါ။",
	"{0} is already in the list. Choose it there.": "{0} စာရင်းထဲ ရှိပြီးသား ဖြစ်သည်။ စာရင်းထဲမှ ရွေးပါ။",
	"The cost of this purchase cannot be changed.": "ဒီအဝယ်စာရင်း၏ အရင်းကို ပြင်မရပါ။",
	"Check the prices.": "ဈေးများကို ပြန်စစ်ပါ။",
	"Check the price.": "ဈေးကို ပြန်စစ်ပါ။",
	"Write how many kyat you paid for one baht.": "၁ ဘတ်ကို ဘယ်နှစ်ကျပ်ဖြင့် ဝယ်ခဲ့သလဲ ဖြည့်ပါ။",
	"Write how many kyat one baht is.": "၁ ဘတ် ဘယ်နှစ်ကျပ်လဲ ဖြည့်ပါ။",
	"The code {0} already belongs to {1}.": "ကုဒ် {0} ကို {1} အတွက် သုံးထားပြီးသား ဖြစ်သည်။",
	"There is already an item called {0}.": "{0} ဆိုသော ပစ္စည်း ရှိပြီးသား ဖြစ်သည်။",
	"This purchase is already removed.": "ဒီအဝယ်ကို ဖယ်ပြီးသား ဖြစ်သည်။",
	"Pieces of this purchase are already sold or ordered.":
		"ဒီအဝယ်ထဲက ပစ္စည်းများ ရောင်းပြီး သို့မဟုတ် အော်ဒါရပြီး ဖြစ်သည်။",
	"There are not enough pieces in stock.": "လက်ကျန် မလောက်ပါ။",
	"This entry is already removed.": "ဒီစာရင်းကို ဖယ်ပြီးသား ဖြစ်သည်။",
	"There are not that many free pieces.": "ဒီလောက် လက်ကျန် မရှိပါ။",
	"Choose the day.": "ရက်စွဲ ရွေးပါ။",
	"Choose what it was for.": "ဘာအတွက်လဲ ရွေးပါ။",
	"Write the amount.": "ငွေပမာဏ ဖြည့်ပါ။",
	"Write the amount in whole kyat.": "ကျပ်ကို ဒသမမပါဘဲ ဖြည့်ပါ။",
	"Save today's rate first.": "အခု ဘတ်ဈေးကို အရင် သိမ်းပါ။",
	"Choose the first and the last day.": "စမည့်ရက်နှင့် ဆုံးမည့်ရက် ရွေးပါ။",
	// Files
	"This file is too long. Please split it into parts of 3,000 rows.":
		"ဒီဖိုင် ရှည်လွန်းသည်။ အတန်း ၃,၀၀၀ စီ ခွဲပါ။",
	"There are no items in this file.": "ဒီဖိုင်ထဲ ပစ္စည်း မရှိပါ။",
	"Row {0}: {1}": "အတန်း {0} - {1}",
	'"{0}" looks like a sum, not an item': '"{0}" သည် ပစ္စည်းမဟုတ်ဘဲ စုစုပေါင်း ဖြစ်ပုံရသည်',
	"no item name": "ပစ္စည်းအမည် မပါ",
	"{0}: Excel made a date of this. Write it as text":
		"{0} - Excel က ရက်စွဲအဖြစ် ပြောင်းလိုက်သည်။ စာသား (Text) အဖြစ် ရေးပါ",
	'{0}: pieces "{1}" is not clear': '{0} - အရေအတွက် "{1}" မရှင်းပါ',
	'{0}: cost "{1}" is not clear': '{0} - ဝယ်ဈေး "{1}" မရှင်းပါ',
	'{0}: selling price "{1}" is not clear': '{0} - ရောင်းဈေး "{1}" မရှင်းပါ',
	"{0}: write the selling price in baht": "{0} - ရောင်းဈေးကို ဘတ်ဖြင့် ရေးပါ",
	'{0}: currency "{1}" is not clear': '{0} - ငွေကြေး "{1}" မရှင်းပါ',
	'{0}: rate "{1}" is not clear': '{0} - ဘတ်ဈေး "{1}" မရှင်းပါ',
	"There is nothing to add.": "ထည့်စရာ မရှိပါ။",
	"This spreadsheet cannot be read: {0}": "ဒီဇယားဖိုင် ဖတ်မရပါ - {0}",
	"This spreadsheet is empty.": "ဒီဇယားဖိုင်ထဲ ဘာမှ မရှိပါ။",
	"The letters in this CSV file cannot be read. Please save it as Excel (.xlsx) instead.":
		"ဒီ CSV ဖိုင်၏ စာလုံးများ ဖတ်မရပါ။ Excel (.xlsx) အဖြစ် သိမ်းပါ။",
	"This CSV file cannot be read: {0}": "ဒီ CSV ဖိုင် ဖတ်မရပါ - {0}",
	"The first row needs the headings Item, Pieces, Cost and Price. Code, Size and Colour are welcome too.":
		"ပထမအတန်းတွင် ပစ္စည်း၊ အရေအတွက်၊ ဝယ်ဈေး၊ ရောင်းဈေး ခေါင်းစဉ်များ ပါရမည်။ ကုဒ်၊ ဆိုဒ်၊ အရောင် လည်း ထည့်နိုင်သည်။",
	// Backup
	"the phone of {0}": "{0} ၏ ဖုန်းထဲ",
	"a file": "ဖိုင်အဖြစ်",
	"The password needs at least 8 letters or numbers.":
		"စကားဝှက်တွင် အနည်းဆုံး စာလုံး သို့မဟုတ် ဂဏန်း ၈ လုံး ပါရမည်။",
	"Choose a backup password on the main device first.": "ပင်မစက်တွင် မိတ္တူ စကားဝှက်ကို အရင် သတ်မှတ်ပါ။",
	"An old file is in the way: {0}": "ဖိုင်အဟောင်းတစ်ခု ခံနေသည် - {0}",
	"The backup could not be made: {0}": "မိတ္တူ လုပ်မရပါ - {0}",
	"Today's copy could not be made: {0}": "ဒီနေ့ မိတ္တူ လုပ်မရပါ - {0}",
	"Password: {0}": "စကားဝှက် - {0}",
	"Key: {0}": "သော့ - {0}",
	"No random numbers: {0}": "ဒီစက်တွင် စကားဝှက်ဖြင့် ပိတ်၍မရပါ - {0}",
	"This is not a Local Store backup.": "ဒါက Local Store မိတ္တူ မဟုတ်ပါ။",
	"Wrong password, or the file is damaged.": "စကားဝှက် မှားနေသည် သို့မဟုတ် ဖိုင် ပျက်နေသည်။",
	"There is no room for the backup: {0}": "မိတ္တူအတွက် နေရာ မလောက်ပါ - {0}",
	"There is no room for the copy: {0}": "မိတ္တူအတွက် နေရာ မလောက်ပါ - {0}",
	"No room for a copy: {0}": "မိတ္တူအတွက် နေရာ မလောက်ပါ - {0}",
	"This copy is no longer there.": "ဒီမိတ္တူ မရှိတော့ပါ။",
	"The copies cannot be read: {0}": "ဒီစက်ထဲရှိ မိတ္တူများကို ဖတ်မရပါ - {0}",
	"This backup is damaged.": "ဒီမိတ္တူ ပျက်နေသည်။",
	"Choose the backup again.": "မိတ္တူကို ပြန်ရွေးပါ။",
	"Write the password again.": "စကားဝှက်ကို ပြန်ရေးပါ။",
	// From the Android app
	"This device has no file chooser.": "ဒီစက်တွင် ဖိုင်ရွေးစရာ app မရှိပါ။",
	"the place cannot be opened": "ထိုနေရာ ဖွင့်မရပါ",
	"the written file is not complete": "ဖိုင် အပြည့်အစုံ မသိမ်းရသေးပါ",
	"the store answered {0}": "ဆိုင်ပရိုဂရမ်၏ အဖြေ {0}",
};

const MONTHS = [
	"ဇန်နဝါရီ",
	"ဖေဖော်ဝါရီ",
	"မတ်",
	"ဧပြီ",
	"မေ",
	"ဇွန်",
	"ဇူလိုင်",
	"သြဂုတ်",
	"စက်တင်ဘာ",
	"အောက်တိုဘာ",
	"နိုဝင်ဘာ",
	"ဒီဇင်ဘာ",
];

const burmese = (localStorage.getItem("language") || navigator.language || "").startsWith("my");
document.documentElement.lang = burmese ? "my" : "en";

const fill = (text, values) => text.replace(/\{(\d)\}/g, (_, n) => values[n]);

/** A text of the screen in the language of this device. */
const tr = (text, ...values) => fill((burmese && SCREEN[text]) || text, values);

const patterns = Object.entries(MESSAGES).map(([english, words]) => [
	new RegExp(
		"^" +
			english.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.+?)") +
			"$",
		"s",
	),
	words,
]);

/** A message from the program in the language of this device. */
function said(text) {
	if (!burmese || !text) return text;
	for (const [pattern, words] of patterns) {
		const found = pattern.exec(text);
		// "Row 7: ..." has another message inside.
		if (found) return fill(words, found.slice(1).map(said));
	}
	// "Shirt: Check the prices." starts with the item it is about.
	const [, item, rest] = /^(.+?): (.+)$/s.exec(text) || [];
	return rest && said(rest) !== rest ? `${item} - ${said(rest)}` : text;
}

/** Day and time, short. */
function clock(at) {
	const d = new Date(at * 1000);
	if (!burmese)
		return d.toLocaleString("en-GB", {
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		});
	return `${MONTHS[d.getMonth()]} ${d.getDate()}၊ ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Switches this device between Burmese and English. */
function changeLanguage() {
	localStorage.setItem("language", burmese ? "en" : "my");
	location.reload();
}

if (burmese) {
	document.title = tr(document.title);
	for (const el of document.querySelectorAll("[data-tr]"))
		el.textContent = tr(el.textContent);
	for (const el of document.querySelectorAll("[placeholder]")) {
		el.placeholder = tr(el.placeholder);
		if (el.ariaLabel) el.ariaLabel = tr(el.ariaLabel);
	}
}
for (const el of document.querySelectorAll(".language")) {
	el.textContent = burmese ? "English" : "မြန်မာ";
	el.onclick = changeLanguage;
}
