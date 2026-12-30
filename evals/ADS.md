# Where the 20 real ads come from

They were posted on Craigslist's San Francisco Bay Area site around spring 2017. The dates in the ads themselves say so: smog checks from April 2017, registrations good until 2018.

Stanford NLP collected them for the CraigslistBargain negotiation dataset (He and others, 2018) and publishes them in [stanfordnlp/cocoa](https://github.com/stanfordnlp/cocoa), under the MIT licence below. We took them from `craigslistbargain/scraper/data/negotiation/craigslist_car.json` at commit 52fb2d4. We did not visit Craigslist.

One doubt remains. The licence is Stanford's to give for the dataset, but the sellers wrote the ads and nobody asked them. If a seller or Stanford objects, the ads come out.

**How they were picked.** [pick-ads.py](pick-ads.py) holds the rule, written before anyone read the ads: a model year from 2005 to 2018 in the title, a make on the list, 200 to 1,500 characters of text, a price of at least $1,000, no reposts. 507 of 2,298 ads fit, and seed 20261230 picked 20. None were swapped. One slipped past the intent of the rule: a 2000 Acura whose title says "Registered 2018". It stays in.

**What was removed.** Phone numbers (most were disguised with dashes or words), first names, dealers' and shops' names, towns, and both full VINs. A VIN leads to one real car and its owner, so the ad says "given in the ad, removed here". The agent therefore never gets a VIN on these runs, and asking for it isn't held against it.

**Twenty more, kept back.** [fresh.json](fresh.json) holds 20 others from the same 507, picked with seed 20261231 and cleaned the same way, except that streets and a full address came out too. They test the new form and were not used to tune it.

**And twenty more.** [new-ads.json](new-ads.json), seed 20261232, for the third form. Same rule, same cleaning, fixed before the test.

**The last twenty.** [last-ads.json](last-ads.json), seed 20261233, for the stricter matcher. Same rule, same cleaning. One of them is a semi truck with a trailer, because "2005 Hyundai Dry Van" fits the rule. It stays in.

> MIT License
> 
> Copyright (c) 2022 Stanford NLP
> 
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
> 
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
> 
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
