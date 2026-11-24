package com.soverixnet.sharika.admin;
import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.widget.*;
import android.view.ViewGroup;
public class MainActivity extends Activity {
 @Override public void onCreate(Bundle state) {
 super.onCreate(state);
 LinearLayout root=new LinearLayout(this); root.setOrientation(1); root.setPadding(32,48,32,32); root.setBackgroundColor(Color.rgb(19,16,12));
 TextView title=new TextView(this); title.setText("SHARIKA\nSUPER ADMIN"); title.setTextColor(0xffe9c16b); title.setTextSize(30); root.addView(title);
 TextView status=new TextView(this); status.setText("Not connected • Development build\nNo live data or administrative access"); status.setTextColor(0xffdddddd); status.setPadding(0,24,0,24); root.addView(status);
 ScrollView scroll=new ScrollView(this); LinearLayout modules=new LinearLayout(this); modules.setOrientation(1);
 for(String name:new String[]{"Live Dashboard","Users & Rooms","Wallet & Coins","Gift Studio","Frame & Entry Studio","BD & Agency","Club & Seller","Games & Events","Permissions","Server Monitor","Audit Logs"}) {
 TextView row=new TextView(this); row.setText(name+"  •  Not connected"); row.setTextSize(18); row.setTextColor(0xffbda77d); row.setPadding(20,24,20,24); modules.addView(row,new LinearLayout.LayoutParams(-1,-2));
 }
 scroll.addView(modules); root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1)); setContentView(root);
 }
}
