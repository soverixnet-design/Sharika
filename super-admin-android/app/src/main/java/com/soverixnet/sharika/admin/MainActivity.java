package com.soverixnet.sharika.admin;
import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.widget.*;
import android.text.InputType;
import android.view.WindowManager;
import org.json.JSONObject;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.io.InputStream;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
public class MainActivity extends Activity {
 private final ExecutorService io=Executors.newSingleThreadExecutor();
 private static final String API="https://sharika-api-staging.soverixnet.workers.dev/api/v1/admin/";
 private static final String AUTH="https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=AIzaSyAuKw-SVccI_bN4GSC6tOEC1yUm6lkBxQA";
 private String token; private LinearLayout root; private TextView status;
 private int generation;
 @Override public void onCreate(Bundle b){super.onCreate(b);getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);login();}
 private void base(){root=new LinearLayout(this);root.setOrientation(1);root.setPadding(32,48,32,24);root.setBackgroundColor(0xff13100c);setContentView(root);label("SHARIKA SUPER ADMIN",26,0xffe9c16b);status=label("STAGING",14,0xffdddddd);}
 private TextView label(String s,int size,int color){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setPadding(0,12,0,12);root.addView(t);return t;}
 private void login(){generation++;token=null;base();EditText email=new EditText(this),password=new EditText(this);email.setHint("Admin email");email.setInputType(33);password.setHint("Password");password.setInputType(129);root.addView(email);root.addView(password);Button sign=new Button(this);sign.setText("Secure sign in");root.addView(sign);sign.setOnClickListener(v->{sign.setEnabled(false);status.setText("Verifying server role…");String e=email.getText().toString().trim(),p=password.getText().toString();password.setText("");int g=generation;io.execute(()->{try{JSONObject body=new JSONObject().put("email",e).put("password",p).put("returnSecureToken",true);String jwt=request(AUTH,null,body).getString("idToken");JSONObject role=request(API+"status",jwt,null);if(!"super".equals(role.optString("role")))throw new Exception("Super Admin access required");runOnUiThread(()->{if(g==generation&&!isFinishing()){token=jwt;dashboard();}});}catch(Exception ex){runOnUiThread(()->{if(g==generation){status.setText("Sign-in failed or access denied");sign.setEnabled(true);}});}});});}
 private void dashboard(){base();status.setText("Super Admin verified • Staging • Read-only");Button manage=new Button(this);manage.setText("Open management panel");root.addView(manage);
 manage.setOnClickListener(v->startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse("https://sharika-admin-staging.soverixnet.workers.dev/admin/"))));
 Button out=new Button(this);out.setText("Sign out");root.addView(out);out.setOnClickListener(v->login());ScrollView scroll=new ScrollView(this);LinearLayout list=new LinearLayout(this);list.setOrientation(1);scroll.addView(list);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));String[][] pages={{"Dashboard","dashboard"},{"Users","users"},{"Rooms","rooms"},{"Wallet ledger","ledger"},{"Gifts","gifts"},{"Clubs","clubs/list"},{"Analytics","analytics"},{"Roles","roles"},{"Audit logs","audit"},{"Feature health","feature-health"}};for(String[] page:pages){Button b=new Button(this);b.setText(page[0]);list.addView(b);b.setOnClickListener(v->load(page[0],page[1]));}}
 private void load(String name,String endpoint){base();status.setText(name+" • Loading…");Button back=new Button(this);back.setText("Back to dashboard");root.addView(back);back.setOnClickListener(v->{generation++;dashboard();});ScrollView scroll=new ScrollView(this);TextView data=new TextView(this);data.setTextColor(Color.WHITE);data.setTextIsSelectable(true);scroll.addView(data);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));int g=++generation;String jwt=token;io.execute(()->{try{JSONObject result=request(API+endpoint,jwt,null);runOnUiThread(()->{if(g==generation){status.setText(name+" • Server response");data.setText(display(result,0));}});}catch(Exception ex){runOnUiThread(()->{if(g==generation)status.setText("Request failed. Sign in again if session expired.");});}});}
 private String display(Object value,int depth){
   if(value==null||value==JSONObject.NULL)return "—";
   StringBuilder lines=new StringBuilder();
   if(value instanceof JSONObject){
     JSONObject obj=(JSONObject)value;
     java.util.Iterator<String> keys=obj.keys();
     while(keys.hasNext()){
       String key=keys.next();
       if(lines.length()>0)lines.append("\n");
       lines.append(key.replace('_',' ')).append("  ").append(display(obj.opt(key),depth+1));
     }
   }else if(value instanceof org.json.JSONArray){
     org.json.JSONArray rows=(org.json.JSONArray)value;
     if(rows.length()==0)return "No records";
     for(int i=0;i<rows.length();i++)lines.append("\n\n").append(display(rows.opt(i),depth+1));
   }else return String.valueOf(value);
   return lines.toString();
 }
 private JSONObject request(String url,String jwt,JSONObject body)throws Exception{HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();try{c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(15000);c.setRequestProperty("Accept","application/json");if(jwt!=null)c.setRequestProperty("Authorization","Bearer "+jwt);if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");try(java.io.OutputStream o=c.getOutputStream()){o.write(body.toString().getBytes(StandardCharsets.UTF_8));}}int code=c.getResponseCode();if(code<200||code>=300)throw new Exception("HTTP "+code);try(InputStream in=c.getInputStream();java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(out.size()+n>4000000)throw new Exception("Response too large");out.write(buf,0,n);}return new JSONObject(out.toString("UTF-8"));}}finally{c.disconnect();}}
 @Override protected void onDestroy(){generation++;token=null;io.shutdownNow();super.onDestroy();}
}
