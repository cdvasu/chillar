package com.cdvasu.chillar;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class DbTest {
    static final String SETUP = "[{t:meta,row:{k:budget,v:'1600000'}},"
            + "{t:pots,row:{id:food,name:Food,amt:600000,daily:1,icon:food,pos:0,gone:0}},"
            + "{t:accounts,row:{id:spend,name:Spend,pos:0,gone:0}},{t:accounts,row:{id:savings,name:Savings,pos:1,gone:0}},"
            + "{t:months,row:{start:100,end:130,budget:1600000}},"
            + "{t:entries,row:{id:a,kind:add,amt:1600000,src:null,dst:spend,pot:null,note:'',day:100,made:1}}]";
    Db db;

    @Before public void open() throws Exception { db = new Db(RuntimeEnvironment.getApplication(), "t.db"); db.apply(SETUP); }

    int count(String t) throws Exception { return new JSONObject(db.load()).getJSONArray(t).length(); }

    void refused(String ops) throws Exception {
        String before = db.load();
        try { db.apply(ops); fail("accepted: " + ops); } catch (Exception expected) { }
        assertEquals(before, db.load());
    }

    @Test public void survivesReopening() throws Exception {
        String before = db.load();
        db.close();
        db = new Db(RuntimeEnvironment.getApplication(), "t.db");
        assertEquals(before, db.load());
    }

    @Test public void badChangeRollsBackTheWholeList() throws Exception {
        String good = "{t:entries,row:{id:b,kind:spend,amt:5000,src:spend,dst:null,pot:food,note:'',day:100,made:2}}";
        refused("[" + good + ",{t:entries,row:{id:c,kind:spend,amt:-1,src:spend,dst:null,pot:food,note:'',day:100,made:3}}]");
        refused("[{t:entries,row:{id:c,kind:move,amt:5,src:spend,dst:spend,pot:null,note:'',day:100,made:3}}]");
        refused("[{t:entries,row:{id:c,kind:add,amt:5,src:null,dst:nowhere,pot:null,note:'',day:100,made:3}}]");
        refused("[{t:entries,row:{id:c,kind:add,amt:5.5,src:null,dst:spend,pot:null,note:'',day:100,made:3}}]");
        refused("[{t:sqlite_master,del:x}]");
        db.apply("[" + good + "]");
        assertEquals(2, count("entries"));
    }

    @Test public void updatesKeepLinkedEntries() throws Exception {
        db.apply("[{t:accounts,row:{id:spend,name:Daily,pos:0,gone:0}}]");
        assertEquals(1, count("entries"));
        assertEquals(2, count("accounts"));
    }

    @Test public void backupRoundTripAndBadBackup() throws Exception {
        String saved = db.load();
        db.apply("[{t:entries,del:a}]");
        for (String bad : new String[]{"hello", "{}", saved.replace("\"kind\":\"add\"", "\"kind\":\"zzz\"")}) {
            String before = db.load();
            try { db.restore(bad); fail(); } catch (Exception expected) { }
            assertEquals(before, db.load());
        }
        db.restore(saved);
        assertEquals(saved, db.load());
    }
}
