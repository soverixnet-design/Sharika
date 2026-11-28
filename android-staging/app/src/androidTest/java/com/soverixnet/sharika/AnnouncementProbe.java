package com.soverixnet.sharika;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.view.View;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import org.json.JSONArray;
import org.json.JSONObject;

public final class AnnouncementProbe extends Instrumentation {
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    @Override public void onStart(){
        Bundle report=new Bundle();
        try {
            Intent intent=new Intent(getTargetContext(),SharikaActivity.class);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Activity host=startActivitySync(intent);
            for(String kind:new String[]{"game","gift","cp","lucky","recharge"}){
                final Throwable[] failure={null};
                runOnMainSync(()->{
                    SharikaWinnerTicker probe=null;
                    try{
                        FrameLayout root=host.findViewById(android.R.id.content);
                        probe=new SharikaWinnerTicker(host,root,()->false);
                        Field running=SharikaWinnerTicker.class.getDeclaredField("running");
                        running.setAccessible(true);running.setBoolean(probe,true);
                        Method ingest=SharikaWinnerTicker.class.getDeclaredMethod("ingest",JSONArray.class);
                        ingest.setAccessible(true);
                        ingest.invoke(probe,new JSONArray().put(new JSONObject().put("kind",kind)
                            .put("id",1).put("amount",100).put("name","QA")));
                        LinearLayout banner=(LinearLayout)root.getChildAt(root.getChildCount()-1);
                        if(!banner.isShown() || !(banner.getBackground() instanceof android.graphics.drawable.AnimatedImageDrawable))
                            throw new AssertionError("Missing animated banner "+kind);
                        report.putString(kind,"visible with animated WebP");
                    } catch(Throwable e){failure[0]=e;}
                    finally{if(probe!=null)probe.destroy();}
                });
                if(failure[0]!=null)throw failure[0];
            }
            report.putString("result","five banners passed");
            finish(Activity.RESULT_OK,report);
        }catch(Throwable error){report.putString("failure",error.toString());finish(Activity.RESULT_CANCELED,report);}
    }
}
